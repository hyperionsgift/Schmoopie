import { genkit } from 'genkit';
import { googleAI } from '@genkit-ai/googleai';

const apiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;
const rawModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const modelName = rawModel.replace(/^googleai\//, '');

if (!apiKey || apiKey.includes('REPLACE_WITH')) {
  console.warn(
    'GOOGLE_API_KEY / GEMINI_API_KEY is missing or contains a placeholder. AI-assisted features will fail until configured in .env.'
  );
}

export const ai = genkit({
  plugins: [googleAI({ apiKey, models: [modelName] })],
  model: `googleai/${modelName}`,
});
