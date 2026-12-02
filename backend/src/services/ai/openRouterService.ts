const DEFAULT_MODEL = "nvidia/nemotron-3-ultra-550b-a55b:free";

export async function createOpenRouterJson(
  { system, user, maxTokens }: { system: string; user: object; maxTokens: number },
  { env = process.env, request = fetch } = {},
) {
  const key = env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OpenRouter is not configured.");

  const response = await request("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(35000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: env.OPENROUTER_MODEL || DEFAULT_MODEL,
      temperature: 0,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify(user) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`OpenRouter returned HTTP ${response.status}.`);
  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new Error("OpenRouter returned no text.");
  return JSON.parse(content.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi, ""));
}
