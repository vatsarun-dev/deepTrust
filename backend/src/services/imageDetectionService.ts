import axios from "axios";
import FormData from "form-data";
import fs from "node:fs/promises";
import path from "node:path";

const endpoint = "https://api.sightengine.com/1.0/check.json";
const variables = ["SIGHTENGINE_API_USER", "SIGHTENGINE_API_SECRET"] as const;
const imageLimit = 12_000_000;

export type ScanFailure = "credentials_rejected" | "unsupported_media" | "timeout" | "rate_limit" | "provider_failure" | "frame_extraction_failed";
export type ImageScan = { status: "completed"; score: number } | { status: ScanFailure };
export type ScanConfiguration = { status: "not_configured"; variables: (typeof variables)[number][] } | null;

export function scanConfiguration(): ScanConfiguration {
  const missing = variables.filter(name => {
    const value = process.env[name]?.trim();
    return !value || /^(?:your|replace|change|example|placeholder|dummy|insert|paste|todo|x{3,}|<|\{|\$\{|\[)|^(?:test|none|null|undefined|api[ _-]?(?:user|secret))$/i.test(value);
  });
  return missing.length ? { status: "not_configured", variables: missing } : null;
}

export function statusFromScore(score: number) {
  if (score >= 0.85) return "AI_GENERATED";
  if (score >= 0.6) return "LIKELY_AI_GENERATED";
  if (score >= 0.4) return "POSSIBLY_AI_GENERATED";
  return "LIKELY_AUTHENTIC";
}

function classifyFailure(http: number | undefined, type: string | undefined): ScanFailure {
  if (http === 401 || http === 403 || type === "credentials_error") return "credentials_rejected";
  if (http === 429 || type === "usage_limit") return "rate_limit";
  if (http === 408 || http === 504) return "timeout";
  if (http === 413 || http === 415 || type === "media_error") return "unsupported_media";
  return "provider_failure";
}

async function scanImage(input: string | { path?: string; buffer?: Buffer; mimetype?: string; originalname?: string }): Promise<ImageScan> {
  const file = typeof input === "string" ? { path: input, mimetype: "image/jpeg" } : input;
  try {
    if ((file.buffer?.length ?? (await fs.stat(file.path!)).size) > imageLimit) return { status: "unsupported_media" };
    const buffer = file.buffer ?? await fs.readFile(file.path!);
    const form = new FormData();
    form.append("models", "genai");
    form.append("api_user", process.env.SIGHTENGINE_API_USER!.trim());
    form.append("api_secret", process.env.SIGHTENGINE_API_SECRET!.trim());
    form.append("media", buffer, {
      filename: file.path ? path.basename(file.path) : "upload",
      contentType: file.mimetype || "application/octet-stream",
    });
    const response = await axios.post(endpoint, form, {
      headers: form.getHeaders(),
      timeout: 15000,
      maxRedirects: 0,
      maxBodyLength: imageLimit + 16384,
      maxContentLength: 1024 * 1024,
      validateStatus: () => true,
    });
    const { status, data } = response;
    if (status !== 200 || data?.status !== "success") return { status: classifyFailure(status, data?.error?.type) };
    const score = data?.type?.ai_generated;
    if (!Number.isFinite(score) || score < 0 || score > 1) return { status: "provider_failure" };
    return { status: "completed", score };
  } catch (error) {
    if (axios.isAxiosError(error) && ["ECONNABORTED", "ETIMEDOUT"].includes(error.code || "")) return { status: "timeout" };
    return { status: "provider_failure" };
  }
}

export async function analyzeImage(input: Parameters<typeof scanImage>[0]) {
  const scan = scanConfiguration() ?? await scanImage(input);
  return { ...scan, syntheticMedia: { status: scan.status === "completed" ? statusFromScore(scan.score) : "ANALYSIS_UNAVAILABLE" } };
}

export { scanImage };
