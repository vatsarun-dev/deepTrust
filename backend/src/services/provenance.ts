import { backendRoot } from "../config/paths.js";
import { exiftoolPath } from "exiftool-vendored";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { typeFromSignature } from "./mediaStorageService.js";
import { access, open } from "node:fs/promises";
import { interpretManifest, type CredentialFinding } from './credentialFindings.js';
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

async function pythonCredentials(file: string): Promise<CredentialFinding> {
  try {
    const configured = process.env.PYTHON_BIN?.trim();
    const defaultInterpreter = path.join(backendRoot, ".venv",
      ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"]));
    const args = [path.join(backendRoot, "src", "services", "contentCredentials.py"), file];
    const report = await jsonTool(configured || defaultInterpreter, args).catch(async error => {
      if (error.code !== "ENOENT" || !configured || configured === defaultInterpreter) throw error;
      await access(defaultInterpreter);
      return jsonTool(defaultInterpreter, args);
    });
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

async function credentials(file: string): Promise<CredentialFinding> {
  if (path.extname(file).toLowerCase() === ".webm") return { status: "unsupported_media" };
  const result = await pythonCredentials(file);
  if (!["interpreter_missing", "package_missing", "runtime_blocked", "verification_failed"].includes(result.status)) return result;
  try {
    const report = await jsonTool(process.execPath,
      [path.join(backendRoot, "src", "services", "contentCredentialsWasm.mjs"), file]);
    if (report?.status === "none_found" || report?.status === "unsupported_media") return { status: report.status };
    if (!report || report.status) return result;
    const finding = interpretManifest(report);
    return finding.status === "verification_failed" ? result : finding;
  } catch {
    return result;
  }
}

async function inspectOriginal(file: string) {
  const [metadataResult, c2pa] = await Promise.all([metadata(file), credentials(file)]);
  return { metadata: metadataResult, c2pa, browserFallback: !process.env.C2PA_TRUST_ANCHORS };
}

export { inspectOriginal, interpretManifest };
