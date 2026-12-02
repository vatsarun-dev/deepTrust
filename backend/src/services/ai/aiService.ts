import * as geminiService from "./geminiService.js";

type CompletionOptions = { system?: string; temperature?: number; maxTokens?: number };

async function generateStructured({ system, user, temperature = 0, maxTokens = 1800 }) {
  return geminiService.createJsonCompletion({ system, user, temperature, maxTokens });
}

async function embed(inputs) {
  return geminiService.createEmbeddings(inputs);
}

function getStatus() {
  return geminiService.getGeminiStatus();
}

async function analyze(data, options: CompletionOptions = {}) {
  const system = options.system || "Analyze the provided input and return JSON output.";
  const user = typeof data === "string" ? data : JSON.stringify(data);
  return generateStructured({ system, user, temperature: options.temperature || 0, maxTokens: options.maxTokens || 1800 });
}

async function reason(context, prompt, options: CompletionOptions = {}) {
  const system = options.system || "Perform step-by-step reasoning based on the context and prompt provided. Return JSON.";
  const user = `CONTEXT:\n${JSON.stringify(context)}\n\nPROMPT:\n${prompt}`;
  return generateStructured({ system, user, temperature: options.temperature || 0, maxTokens: options.maxTokens || 1800 });
}

export { generateStructured, embed, getStatus, analyze, reason };
export { createJsonCompletion, createEmbeddings, getGeminiStatus, GeminiServiceError } from "./geminiService.js";
