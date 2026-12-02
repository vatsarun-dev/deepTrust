import test from "node:test";
import assert from "node:assert/strict";
import { verifyNews } from "../services/newsVerification.js";

const env = { TVLY_API_KEY: "test", OPENROUTER_API_KEY: "test" };
function mockProviders(citations, results = [{ title: "Official record", content: "The council voted on Tuesday.", url: "https://example.org/record" }]) {
  const calls: { url: string; body: object }[] = [];
  async function request(url, options) {
    calls.push({ url, body: JSON.parse(options.body) });
    if (url.includes("tavily")) return Response.json({ results });
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      verdict: "TRUE",
      summary: "The record confirms the vote [E1].",
      technical: "The official record supports the date [E1].",
      advice: "Read the full council record before sharing the claim [E1].",
      citations,
    }) } }] });
  }
  return { request, calls };
}
test("search precedes inference and the model receives retrieved excerpts", async () => {
  const { request, calls } = mockProviders(["E1"]);
  const result = await verifyNews("The council voted on Tuesday.", { request, env });
  assert.equal(result.verdict, "TRUE");
  assert.deepEqual(result.explanation, {
    simple: "The record confirms the vote [E1].",
    technical: "The official record supports the date [E1].",
    advice: "Read the full council record before sharing the claim [E1].",
  });
  assert.equal(calls.length, 2);
  assert.match(JSON.stringify(calls[1].body), /example.org\/record/);
});
test("unknown source IDs cannot support a verdict", async () => {
  const { request } = mockProviders(["E8"]);
  assert.equal((await verifyNews("A claim", { request, env })).verdict, "UNVERIFIED");
});
test("an empty search skips inference", async () => {
  const { request, calls } = mockProviders([], []);
  assert.equal((await verifyNews("A claim", { request, env })).verdict, "UNVERIFIED");
  assert.equal(calls.length, 1);
});
test("preserve sources when model credentials are absent", async () => {
  const { request } = mockProviders(["E1"]);
  const result = await verifyNews("A claim", { request, env: { TVLY_API_KEY: "test" } });
  assert.equal(result.evidence.length, 1);
  assert.equal(result.verdict, "UNVERIFIED");
});
