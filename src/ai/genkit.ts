import { genkit } from 'genkit';
import { googleAI } from '@genkit-ai/googleai';

const apiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;
const configuredModel = process.env.GEMINI_MODEL?.replace(/^googleai\//, '').trim();

const BASE_MODELS = [
  ...(configuredModel ? [configuredModel] : []),
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3-flash-preview',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
];

const UNIQUE_MODELS = Array.from(new Set(BASE_MODELS));
export const GEMINI_MODEL_CHAIN = UNIQUE_MODELS.map((m) => `googleai/${m}`);

if (!apiKey || apiKey.includes('REPLACE_WITH')) {
  console.warn(
    'GOOGLE_API_KEY / GEMINI_API_KEY is missing or contains a placeholder. AI-assisted features will fail until configured in .env.'
  );
}

export const ai = genkit({
  plugins: [googleAI({ apiKey, models: UNIQUE_MODELS })],
  model: GEMINI_MODEL_CHAIN[0],
});

function isRetryableGeminiError(err: unknown): boolean {
  const anyErr = err as { status?: number; code?: string | number; message?: string } | null;
  const status = Number(anyErr?.status || anyErr?.code || 0);
  if (status === 503 || status === 429 || status === 500 || status === 504 || status === 404) {
    return true;
  }
  const msg = String(anyErr?.message || err || '').toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('service unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('temporarily') ||
    msg.includes('not found')
  );
}

/**
 * Runs a Genkit model invocation with automatic fallback across Gemini Flash models
 * whenever a model hits transient 503 high-demand spikes or rate limits.
 */
export async function runWithGeminiFallback<T>(
  operationName: string,
  invoke: (model: string) => Promise<T>
): Promise<T> {
  let lastError: unknown = null;
  for (let i = 0; i < GEMINI_MODEL_CHAIN.length; i++) {
    const model = GEMINI_MODEL_CHAIN[i];
    try {
      return await invoke(model);
    } catch (err) {
      lastError = err;
      const hasMore = i < GEMINI_MODEL_CHAIN.length - 1;
      if (hasMore && isRetryableGeminiError(err)) {
        console.warn(
          `[genkit:${operationName}] ${model} failed transiently (${
            err instanceof Error ? err.message.slice(0, 140) : String(err)
          }); falling back to ${GEMINI_MODEL_CHAIN[i + 1]}`
        );
        continue;
      }
      throw err;
    }
  }
  throw lastError || new Error(`All Gemini models failed for ${operationName}.`);
}
