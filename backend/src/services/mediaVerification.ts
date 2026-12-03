import { inspectOriginal } from "./provenance.js";
import { scanConfiguration, scanImage } from "./imageDetectionService.js";
import { analyzeVideo } from "./videoAnalysisService.js";
import { provenanceSummary } from "./credentialFindings.js";

async function externalResult(file: Pick<Express.Multer.File, "path" | "mimetype"> & Partial<Express.Multer.File>, kind: "image" | "video", requested: boolean) {
  if (!requested) return { status: "not_requested" as const };
  const configuration = scanConfiguration();
  if (configuration) return configuration;
  if (kind === "image") return scanImage(file);
  const { syntheticMedia, mediaType, ...result } = await analyzeVideo(file);
  return result;
}

export async function verifyLinkedVideo(file: { path: string; mimetype: string }) {
  const visualScan = await externalResult(file, "video", true);
  const c2pa: import("./credentialFindings.js").CredentialFinding = { status: "linked_copy" };
  return {
    mediaType: "video",
    source: "youtube",
    provenance: { c2pa, metadata: { status: "not_checked", tags: {} }, browserFallback: false },
    visualScan,
    explanation: "The visual scan uses frames from the version served by YouTube.",
    syntheticMedia: { status: "INCONCLUSIVE", isAiGenerated: null },
  };
}

export async function verifyMedia(file: Express.Multer.File, kind: "image" | "video", externalScan = false) {
  const [provenance, visualScan] = await Promise.all([
    inspectOriginal(file.path),
    externalResult(file, kind, externalScan),
  ]);
  const declaration = provenance.c2pa.declaration;
  const explanation = provenanceSummary(provenance.c2pa);
  return { mediaType: kind, provenance, visualScan, explanation, syntheticMedia: {
    status: declaration ?? "INCONCLUSIVE",
    isAiGenerated: declaration === "AI_GENERATED" ? true : null,
  } };
}
