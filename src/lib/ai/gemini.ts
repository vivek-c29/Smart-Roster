// Minimal Gemini API client (server-only). Uses plain fetch, no SDK, so it is easy to read.
// Docs: https://ai.google.dev/api/generate-content  (function calling = "tools").
// The API key comes from .env and never reaches the browser.

export type GeminiPart = {
  text?: string;
  functionCall?: { name: string; args?: Record<string, unknown> };
  functionResponse?: { name: string; response: Record<string, unknown> };
  thoughtSignature?: string; // returned by newer models; we send parts back exactly as received
};

export type GeminiContent = { role: "user" | "model"; parts: GeminiPart[] };

export type FunctionDeclaration = {
  name: string;
  description: string;
  parameters?: {
    type: "object";
    properties: Record<string, { type: "string" | "number" | "boolean"; description: string; enum?: string[] }>;
    required?: string[];
  };
};

export class AiNotConfiguredError extends Error { }

/** True when a Gemini key is set, so the UI can show or hide AI buttons. */
export function aiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY);
}

// Default model, then a lighter fallback used when the first is overloaded (HTTP 503/429) or slow.
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const FALLBACK_MODEL = "gemini-flash-lite-latest";
const TIMEOUT_MS = 40000;

/** One call to Gemini. Returns the model's reply content (text parts and/or function calls). */
export async function generate(
  systemText: string,
  contents: GeminiContent[],
  tools: FunctionDeclaration[] = [],
): Promise<GeminiContent> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiNotConfiguredError("AI is not configured: add GEMINI_API_KEY to the environment.");

  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: systemText }] },
    contents,
    generationConfig: { temperature: 0.2 },
  };
  if (tools.length > 0) body.tools = [{ functionDeclarations: tools }];

  const models = [process.env.GEMINI_MODEL || DEFAULT_MODEL, FALLBACK_MODEL];
  let lastError = "unknown error";

  for (const model of models) {
    let response: Response;
    try {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS), // never wait forever
      });
    } catch {
      lastError = `${model} did not answer within ${TIMEOUT_MS / 1000} s`;
      continue; // try the fallback model
    }

    const json = await response.json();
    if (!response.ok) {
      lastError = String(json?.error?.message ?? `HTTP ${response.status}`).slice(0, 200);
      // Busy or rate-limited: try the fallback. Any other error (bad key, bad request): stop.
      if (response.status === 503 || response.status === 429 || response.status === 500) continue;
      break;
    }

    const content = json?.candidates?.[0]?.content as GeminiContent | undefined;
    if (!content || !Array.isArray(content.parts)) {
      return { role: "model", parts: [{ text: "(The AI returned an empty answer. Please try rephrasing.)" }] };
    }
    return { role: "model", parts: content.parts };
  }
  throw new Error(`The AI service is unavailable right now (${lastError}). Please try again in a minute.`);
}

/** Join the text parts of a reply. */
export function textOf(content: GeminiContent): string {
  return content.parts
    .map((p) => p.text ?? "")
    .join("")
    .trim();
}
