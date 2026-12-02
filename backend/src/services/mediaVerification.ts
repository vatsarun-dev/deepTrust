import { inspectOriginal } from "./provenance.js";
import { scanConfiguration, scanImage } from "./imageDetectionService.js";
import { analyzeVideo } from "./videoAnalysisService.js";

async function externalResult(file: Express.Multer.File, kind: "image" | "video", requested: boolean) {
  if (!requested) return { status: "not_requested" as const };
  const configuration = scanConfiguration();
  if (configuration) return configuration;
  if (kind === "image") return scanImage(file);
  const { syntheticMedia, mediaType, ...result } = await analyzeVideo(file);
  return result;
}

export async function verifyMedia(file: Express.Multer.File, kind: "image" | "video", externalScan = false) {
  const [provenance, visualScan] = await Promise.all([
    inspectOriginal(file.path),
    externalResult(file, kind, externalScan),
  ]);
  const declaration = provenance.c2pa.declaration;
  const explanation = declaration === "AI_EDITED" ? "A trusted Content Credential declares an AI contribution."
    : declaration === "AI_GENERATED" ? "A trusted Content Credential declares that AI generated this media."
    : "The available evidence does not establish the origin of this media.";
  return { mediaType: kind, provenance, visualScan, explanation, syntheticMedia: {
    status: declaration ?? "INCONCLUSIVE",
    isAiGenerated: declaration === "AI_GENERATED" ? true : null,
  } };
}
