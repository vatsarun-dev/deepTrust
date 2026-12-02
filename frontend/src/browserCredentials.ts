import { Context, createC2pa, Reader } from "@contentauth/c2pa-web";
import wasmSrc from "@contentauth/c2pa-web/resources/c2pa.wasm?url";

export async function checkBrowserCredentials(file: File) {
  const sdk = await createC2pa({ wasmSrc });
  try {
    const context = new Context({
      verify: { verifyAfterReading: true, verifyTrust: true, remoteManifestFetch: false, ocspFetch: false },
    });
    const reader = await Reader.fromBlob(sdk, file.type, file, context);
    if (!reader) return { status: "none_found", source: "browser" };
    const store = await reader.manifestStore();
    const state = store.validation_state;
    const manifest = store.active_manifest && store.manifests?.[store.active_manifest];
    return {
      status: state === "Trusted" ? "trusted" : state === "Valid" ? "untrusted" : state === "Invalid" ? "invalid" : "verification_failed",
      signer: manifest ? manifest.signature_info?.issuer?.slice(0, 200) : undefined,
      source: "browser",
    };
  } finally {
    sdk.dispose();
  }
}
