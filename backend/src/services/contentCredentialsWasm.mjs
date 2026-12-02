import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import init, { WasmReader } from "@contentauth/c2pa-wasm";

async function readCredentials(file) {
  const wasm = await readFile(new URL(import.meta.resolve("@contentauth/c2pa-wasm/c2pa.wasm")));
  await init({ module_or_path: wasm });
  const settings = { verify: {
    verify_after_reading: true,
    verify_trust: true,
    remote_manifest_fetch: false,
    ocsp_fetch: false,
  } };
  if (process.env.C2PA_TRUST_ANCHORS) {
    settings.trust = { trust_anchors: await readFile(process.env.C2PA_TRUST_ANCHORS, "utf8") };
  }
  const reader = await WasmReader.fromBytes(extname(file).slice(1), await readFile(file), JSON.stringify(settings));
  try {
    return JSON.parse(reader.json());
  } finally {
    reader.free();
  }
}

try {
  console.log(JSON.stringify(await readCredentials(process.argv[2])));
} catch (error) {
  const message = String(error);
  const status = /\b(?:ManifestNotFound|JumbfNotFound)\b/.test(message) ? "none_found"
    : /\bNotSupported\b/i.test(message) ? "unsupported_media" : "verification_failed";
  console.log(JSON.stringify({ status }));
}
