import { backendRoot } from "../config/paths.js";
import { exiftoolPath } from "exiftool-vendored";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { typeFromSignature } from "./mediaStorageService.js";
import { open } from "node:fs/promises";
const run = promisify(execFile);

async function jsonTool(command, args) {
  const { stdout } = await run(command, args, { timeout: 20000, maxBuffer: 2 ** 20, windowsHide: true });
  return JSON.parse(stdout);
}

const descriptiveFields = ["Make", "Model", "CameraModelName", "LensModel", "DateTimeOriginal", "CreateDate",
  "ModifyDate", "Software", "Encoder", "EncoderSettings", "CompressorID", "CompressorName", "CreatorTool", "DigitalSourceType"];
const fields = [...descriptiveFields, "FileType", "ImageWidth", "ImageHeight", "Duration"];

async function metadata(file: string) {
  try {
    const handle = await open(file, "r");
    let mime: string | null;
    try {
      const header = Buffer.alloc(32);
      const { bytesRead } = await handle.read(header);
      mime = typeFromSignature(header.subarray(0, bytesRead));
    } finally {
      await handle.close();
    }
    if (!mime) return { status: "unsupported_media", reader: "ExifTool", tags: {} };
    const [tags] = await jsonTool(await exiftoolPath(), ["-j", "-s", ...fields.map(key => "-" + key), path.resolve(file)]);
    if (!tags || tags.Error || !tags.FileType) throw Error("Unreadable tags");
    const selected = Object.fromEntries(fields.filter(key => tags[key] != null && String(tags[key]).trim())
      .map(key => [key, String(tags[key]).slice(0, 200)]));
    return { status: descriptiveFields.some(key => key in selected) ? "extracted" : "no_relevant_metadata",
      reader: "ExifTool", tags: selected };
  } catch {
    return { status: "extraction_failed", reader: "ExifTool", tags: {} };
  }
}

type CredentialResult = { status: string; validation?: string; signer?: string; declaration?: "AI_GENERATED" | "AI_EDITED" | null };

function interpretManifest(report): CredentialResult {
  const manifest = report.manifests?.[report.active_manifest];
  if (!manifest) return { status: "verification_failed" };
  const trusted = report.validation_state === "Trusted" && !report.validation_results?.activeManifest?.failure?.length;
  const actions = (manifest.assertions || []).filter(a => /^c2pa\.actions(?:\.v\d+)?$/.test(a.label))
    .flatMap(a => a.data?.actions || []);
  const source = suffix => 'http://cv.iptc.org/newscodes/digitalsourcetype/' + suffix;
  let declaration: CredentialResult["declaration"] = null;
  for (const action of actions) {
    const type = String(action.digitalSourceType || "").replace(/^https:/, "http:");
    if (action.action === "c2pa.created" && type === source("trainedAlgorithmicMedia")) declaration = "AI_GENERATED";
    else if ((type === source("compositeWithTrainedAlgorithmicMedia") || type === source("trainedAlgorithmicMedia")) && !declaration)
      declaration = "AI_EDITED";
  }
  return { status: trusted ? "trusted" : report.validation_state === "Valid" ? "untrusted" : "invalid",
    validation: ["Trusted", "Valid", "Invalid"].includes(report.validation_state) ? report.validation_state : "unknown",
    signer: String(manifest.signature_info?.issuer || manifest.signature_info?.common_name || "").slice(0, 200), declaration: trusted ? declaration : null };
}

async function credentials(file: string): Promise<CredentialResult> {
  try {
    const interpreter = process.env.PYTHON_BIN?.trim() || path.join(backendRoot, ".venv",
      ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"]));
    const report = await jsonTool(interpreter,
      [path.join(backendRoot, "src", "services", "contentCredentials.py"), file]);
    if (["none_found", "unsupported_media", "verification_failed"].includes(report?.status)) return { status: report.status };
    if (!report || typeof report !== "object" || report.status) return { status: "verification_failed" };
    return interpretManifest(report);
  } catch (error) {
    if (error.code === "ENOENT") return { status: "interpreter_missing" };
    if (/ModuleNotFoundError/.test(error.stderr || "")) return { status: "package_missing" };
    if (/WinError 4551/.test(error.stderr || "")) return { status: "runtime_blocked" };
    return { status: "verification_failed" };
  }
}

async function inspectOriginal(file: string) {
  const [metadataResult, c2pa] = await Promise.all([metadata(file), credentials(file)]);
  return { metadata: metadataResult, c2pa, synthId: "not_checked" };
}

export { inspectOriginal, interpretManifest };
