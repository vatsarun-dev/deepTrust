import type { Request, Response, NextFunction } from "express";
import fs from "fs/promises";
import path from "node:path";
import { verifyNews } from "../services/newsVerification.js";
import { verifyLinkedVideo, verifyMedia } from "../services/mediaVerification.js";
import { downloadYoutubeVideo, youtubeVideoUrl } from "../services/youtubeVideo.js";
import { scanConfiguration } from "../services/imageDetectionService.js";
import { validateUploadedMedia } from "../services/mediaStorageService.js";
import { isDatabaseReady } from "../config/db.js";
import Verification from "../models/Verification.js";
import { signToken } from "../services/signedToken.js";

function clean(value) {
  return String(value || "").trim();
}

function unverifiedWithoutClaim() {
  return {
    claim: "",
    claimType: "not_provided",
    mode: "not_provided",
    intent: "not_provided",
    toolsUsed: [],
    limitations: [],
    verdict: "NOT_APPLICABLE",
    confidence: null,
    confidenceMethod: "No text claim was submitted.",
    summary: "Only the media checks were run.",
    claimBreakdown: [],
    supportingEvidence: [],
    contradictingEvidence: [],
    evidence: [],
    uncertainties: [],
    explanation: {
      simple: "Only the media checks were run.",
      technical: "Claim verification was not run because the request did not include text.",
    },
    recommendedNextSteps: ["Add the accompanying caption or claim to evaluate whether this media supports it."],
  };
}

function selectExplanation(claimVerification, mode) {
  return claimVerification.explanation?.[mode] || null;
}

function consistencyFor(claimText, claimVerification, mediaVerification) {
  if (!claimText || !mediaVerification) {
    return { status: "NOT_APPLICABLE", relationship: "NOT_APPLICABLE", reason: "A claim and media are both required for a consistency assessment." };
  }
  const status = mediaVerification.syntheticMedia?.status;
  if (["AI_GENERATED", "AI_EDITED", "LIKELY_AI_GENERATED", "POSSIBLY_AI_GENERATED"].includes(status)) {
    return {
      status: "UNCERTAIN",
      relationship: "MEDIA_SHOULD_NOT_BE_USED_AS_EVIDENCE",
      reason: "The media has synthetic-generation signals, so it should not be used as proof of the accompanying claim. Claim verification remains independent.",
    };
  }
  if (claimVerification.verdict === "UNVERIFIED") {
    return {
      status: "UNCERTAIN",
      relationship: "INSUFFICIENT_CONTEXT",
      reason: "The claim remains unverified, and media authenticity alone cannot establish the event or context described.",
    };
  }
  return {
    status: "UNCERTAIN",
    relationship: "AUTHENTICITY_DOES_NOT_ESTABLISH_CONTEXT",
    reason: "The available media-forensics result assesses synthetic-generation signals, not whether the media depicts the specific event in the claim.",
  };
}

async function saveVerification(record) {
  if (!isDatabaseReady()) {
    console.warn("[DB] Verification history skipped: database unavailable.");
    return { saved: false, reason: "database_unavailable" };
  }
  try {
    await Verification.create(record);
    console.log("[DB] Verification history saved.");
    return { saved: true, reason: null };
  } catch (error) {
    console.warn(`[DB] Verification history save failed: ${error.message}`);
    return { saved: false, reason: "write_failed" };
  }
}

async function analyzeContent(req: Request, res: Response, next: NextFunction) {
  const files = Array.isArray(req.files) ? undefined : req.files;
  const uploadedFile = files?.media?.[0] || files?.image?.[0] || null;
  const text = clean(req.body?.text);
  const videoUrl = clean(req.body?.videoUrl);
  let linkedFile: Awaited<ReturnType<typeof downloadYoutubeVideo>> | undefined;

  try {
    if (videoUrl) {
      const url = youtubeVideoUrl(videoUrl);
      if (uploadedFile || text || req.body.externalScan !== "true") {
        throw Object.assign(new Error("Submit only the YouTube link and confirm the Sightengine scan."), { status: 400 });
      }
      if (scanConfiguration()) {
        throw Object.assign(new Error("YouTube video checks require Sightengine to be configured on the server."), { status: 503 });
      }
      linkedFile = await downloadYoutubeVideo(url);
    }
    if (!text && !uploadedFile && !linkedFile) {
      res.status(400);
      throw new Error("Provide text, an image, a video, or text with media for analysis.");
    }

    const mediaInfo = uploadedFile ? await validateUploadedMedia(uploadedFile) : null;

    const [claimVerification, mediaResult] = await Promise.all([
      text ? verifyNews(text) : unverifiedWithoutClaim(),
      linkedFile ? verifyLinkedVideo(linkedFile)
        : uploadedFile && mediaInfo ? verifyMedia(uploadedFile, mediaInfo.kind, req.body.externalScan === "true") : null,
    ]);
    const mediaVerification = mediaResult && { ...mediaResult, type: mediaResult.mediaType };
    const visual = mediaResult?.visualScan;
    const reportScanToken = mediaResult && Buffer.byteLength(process.env.AUTH_SESSION_SECRET?.trim() || "") >= 32
      ? signToken("scan", {
        kind: mediaResult.mediaType,
        status: visual?.status,
        score: visual && "score" in visual ? visual.score ?? undefined : undefined,
        framesScanned: visual && "framesScanned" in visual ? visual.framesScanned : undefined,
        framesSampled: visual && "framesSampled" in visual ? visual.framesSampled : undefined,
        credentialDeclaration: mediaResult.provenance.c2pa.declaration || undefined,
      }, 60 * 60 * 1000)
      : undefined;
    const claimMediaConsistency = consistencyFor(text, claimVerification, mediaVerification);
    const requestedMode = clean(req.body?.explanationMode).toLowerCase();
    const explanationMode = requestedMode === "legal" ? "advice"
      : ["technical", "advice"].includes(requestedMode) ? requestedMode : "simple";
    const explanationText = selectExplanation(claimVerification, explanationMode);
    const isDegraded = claimVerification.mode === "unavailable";
    const response = {
      success: true,
      status: isDegraded ? "degraded" : "success",
      aiAvailable: !isDegraded,
      code: isDegraded ? (claimVerification.limitations?.[0] || "PROVIDER_UNAVAILABLE") : null,
      retryable: isDegraded,
      query: text,
      intent: claimVerification.intent || "not_provided",
      answer: claimVerification.summary,
      claimVerification,
      mediaVerification,
      reportScanToken,
      claimMediaConsistency,
      evidence: claimVerification.evidence || [],
      toolsUsed: claimVerification.toolsUsed || [],
      ragUsed: false,
      limitations: claimVerification.limitations || [],
      explanation: {
        mode: explanationMode,
        text: explanationText,
      },
      nextSteps: "recommendedNextSteps" in claimVerification ? claimVerification.recommendedNextSteps : [],
      // Compatibility fields for older consumers of this endpoint.
      verdictStatus: claimVerification.verdict,
      confidence: claimVerification.confidence,
      explanationText,
      sources: claimVerification.evidence || [],
      source: text ? "tavily-openrouter" : "media-forensics",
    };

    const persistence = await saveVerification({
      claim: text,
      claimVerification,
      media: mediaResult ? { type: mediaResult.mediaType } : null,
      mediaVerification,
      claimMediaConsistency,
      evidence: claimVerification.evidence || [],
      explanation: response.explanation,
    });
    res.status(200).json({ ...response, persistence });
  } catch (error) {
    next(error);
  } finally {
    if (uploadedFile?.path) await fs.unlink(uploadedFile.path).catch(() => null);
    if (linkedFile) await fs.rm(path.dirname(linkedFile.path), { recursive: true, force: true }).catch(() => null);
  }
}

export {
  analyzeContent,
  consistencyFor,
};
