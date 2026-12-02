export type CredentialFinding = {
  status: string;
  signer?: string;
  declaration?: "AI_GENERATED" | "AI_EDITED" | null;
};

type Action = { action?: string; digitalSourceType?: string };
type ManifestReport = {
  active_manifest?: string | null;
  validation_state?: string | null;
  validation_results?: { activeManifest?: { failure?: unknown[] | null } | null } | null;
  manifests?: Record<string, {
    signature_info?: { issuer?: string | null; common_name?: string | null } | null;
    assertions?: { label: string; data?: unknown }[] | null;
  }> | null;
};

export function interpretManifest(report: ManifestReport): CredentialFinding {
  const manifest = report.active_manifest && report.manifests?.[report.active_manifest];
  if (!manifest) return { status: "verification_failed" };

  const state = report.validation_state;
  const trusted = state === "Trusted" && !report.validation_results?.activeManifest?.failure?.length;
  const signer = (manifest.signature_info?.issuer || manifest.signature_info?.common_name)?.slice(0, 200);
  if (!trusted) {
    return { status: state === "Valid" ? "untrusted" : state === "Invalid" || state === "Trusted" ? "invalid" : "verification_failed",
      signer, declaration: null };
  }

  let declaration: CredentialFinding["declaration"] = null;
  for (const assertion of manifest.assertions ?? []) {
    if (!/^c2pa\.actions(?:\.v\d+)?$/.test(assertion.label)) continue;
    const data = assertion.data as { actions?: Action[] } | undefined;
    if (!Array.isArray(data?.actions)) continue;
    for (const action of data.actions) {
      const source = String(action?.digitalSourceType || "").replace(/^https:/, "http:");
      const generated = source === "http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia";
      if (generated && action.action === "c2pa.created") return { status: "trusted", signer, declaration: "AI_GENERATED" };
      if (generated || source === "http://cv.iptc.org/newscodes/digitalsourcetype/compositeWithTrainedAlgorithmicMedia") declaration = "AI_EDITED";
    }
  }
  return { status: "trusted", signer, declaration };
}

export function provenanceSummary(finding: CredentialFinding): string {
  if (finding.status === "trusted" && finding.declaration === "AI_GENERATED") return "A trusted Content Credential declares that AI generated this media.";
  if (finding.status === "trusted" && finding.declaration === "AI_EDITED") return "A trusted Content Credential declares an AI contribution.";
  return "The available evidence does not establish the origin of this media.";
}
