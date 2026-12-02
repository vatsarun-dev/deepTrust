import { Context, createC2pa, Reader } from "@contentauth/c2pa-web";
import wasmSrc from "@contentauth/c2pa-web/resources/c2pa.wasm?url";
import { interpretManifest } from "../../backend/src/services/credentialFindings";

export async function checkBrowserCredentials(file: File) {
  const sdk = await createC2pa({ wasmSrc });
  try {
    const context = new Context({
      verify: { verifyAfterReading: true, verifyTrust: true, remoteManifestFetch: false, ocspFetch: false },
    });
    const reader = await Reader.fromBlob(sdk, file.type, file, context);
    if (!reader) return { status: "none_found", source: "browser" };
    return { ...interpretManifest(await reader.manifestStore()), source: "browser" };
  } finally {
    sdk.dispose();
  }
}
