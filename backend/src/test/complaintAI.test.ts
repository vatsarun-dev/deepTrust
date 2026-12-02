import test from "node:test";
import assert from "node:assert/strict";
import { buildComplaintDraft } from "../services/complaintAIService.js";

const input = {
  issueType: "AI Image Misuse",
  description: "Someone posted an altered version of my photo.",
  platform: "Example platform",
  name: "Example complainant",
  evidence: [{ sourceType: "link", link: "https://example.org/post" }],
};

test("complaint drafting uses the configured OpenRouter model and returns its draft", async () => {
  const draft = { title: "Request to review an altered photo", body: "Please review the linked post.", severity: "Medium" };
  const request: typeof fetch = async (url, options) => {
    assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
    const body = JSON.parse(String(options?.body));
    assert.equal(body.model, "nvidia/test-model");
    const report = JSON.parse(body.messages[1].content);
    assert.equal(report.description, input.description);
    assert.match(report.evidence, /example.org\/post/);
    return Response.json({ choices: [{ message: { content: JSON.stringify(draft) } }] });
  };
  const result = await buildComplaintDraft(input, { env: { OPENROUTER_API_KEY: "test", OPENROUTER_MODEL: "nvidia/test-model" }, request });
  assert.equal(result.complaintType, input.issueType);
  assert.deepEqual(result.draft, draft);
});

test("missing AI configuration does not produce a template draft", async () => {
  await assert.rejects(buildComplaintDraft(input, { env: {} }), { status: 503 });
});
