import test from "node:test";
import assert from "node:assert/strict";
import { interpretManifest } from "../services/provenance.js";
function manifest(state, source, action = "c2pa.created") {
  return { active_manifest: "active", validation_state: state, manifests: { active: { assertions: [{
    label: "c2pa.actions.v2", data: { actions: [{ action,
      digitalSourceType: "http://cv.iptc.org/newscodes/digitalsourcetype/" + source }] } }] } } };
}
test("only trusted active credentials can establish a declared AI origin", () => {
  for (const state of ["Invalid", "Valid", undefined])
    assert.equal(interpretManifest(manifest(state, "trainedAlgorithmicMedia")).declaration, null);
  assert.equal(interpretManifest(manifest("Trusted", "trainedAlgorithmicMedia")).declaration, "AI_GENERATED");
});
test("a composite carries a distinct AI editing declaration", () => {
  assert.equal(interpretManifest(manifest("Trusted", "compositeWithTrainedAlgorithmicMedia", "c2pa.edited")).declaration, "AI_EDITED");
});
test("a signature alone is insufficient to infer AI generation", () => {
  assert.equal(interpretManifest(manifest("Trusted", "digitalCapture")).declaration, null);
});
test("an active manifest validation failure rules out a trusted declaration", () => {
  const report = {
    ...manifest("Trusted", "trainedAlgorithmicMedia"),
    validation_results: { activeManifest: { failure: [{ code: "assertion.dataHash.mismatch" }] } },
  };
  assert.equal(interpretManifest(report).status, "invalid");
  assert.equal(interpretManifest(report).declaration, null);
});
