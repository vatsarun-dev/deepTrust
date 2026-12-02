import type { Request, Response, NextFunction } from "express";
import { unlink } from "node:fs/promises";
import { validateUploadedMedia } from "../services/mediaStorageService.js";
import { verifyMedia } from "../services/mediaVerification.js";
import { createOpenRouterJson } from "../services/ai/openRouterService.js";

export async function checkImage(req: Request, res: Response, next: NextFunction) {
  const file = req.file;
  if (!file) {
    res.status(400).json({ message: "Image file is required." });
    return;
  }

  try {
    if (file.mimetype !== "image/jpeg" && file.mimetype !== "image/png") {
      res.status(415).json({ message: "Upload JPEG or PNG." });
      return;
    }
    await validateUploadedMedia(file);
    res.json(await verifyMedia(file, "image", req.body.externalScan === "true"));
  } catch (error) {
    next(error);
  } finally {
    await unlink(file.path).catch(() => {});
  }
}

export async function getImageGuidance(req: Request, res: Response) {
  const { depictsMe, score } = req.body ?? {};
  if (depictsMe !== true || typeof score !== "number" || !Number.isFinite(score) || score <= 0.5 || score > 1) {
    res.status(400).json({ message: "Guidance requires a positive AI estimate and confirmation that the image depicts you." });
    return;
  }

  try {
    const result = await createOpenRouterJson({
      system: [
        "Give concise, practical reporting and legal information to someone who says a likely AI-generated or AI-edited image depicts them.",
        "The detector score is an estimate. It does not prove AI use, anyone's identity, or a legal violation.",
        "The platform, jurisdiction, consent and whether the image has been shared are unknown. Keep guidance jurisdiction-neutral and conditional.",
        "Cover preserving links and relevant records safely, platform reporting and removal if posted without consent, and when to contact local authorities, legal aid or a qualified lawyer.",
        "Do not invent legal rights, statutes, deadlines, contact details or outcomes. Do not suggest downloading or redistributing suspected child sexual abuse material.",
        'Return JSON only with three to five concise plain-text steps: {"steps":["..."]}.',
      ].join(" "),
      user: { depictsMe, estimatedAiScore: score },
      maxTokens: 1600,
    });
    const steps: unknown = result?.steps;
    if (!Array.isArray(steps) || steps.length < 3 || steps.length > 5 ||
      !steps.every(step => typeof step === "string" && step.trim())) {
      throw new Error("Incomplete guidance.");
    }
    res.json({ steps: steps.map(step => step.trim()) });
  } catch {
    res.status(503).json({ message: "AI guidance is unavailable right now. Please try again." });
  }
}
