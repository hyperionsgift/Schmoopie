import {genkit} from 'genkit';
import {googleAI} from '@genkit-ai/googleai';

if (!process.env.GOOGLE_API_KEY || process.env.GOOGLE_API_KEY.includes("REPLACE_WITH")) {
    throw new Error("The GOOGLE_API_KEY environment variable is missing or has a placeholder value. Please create a .env file in your project root and add your Google AI Studio API key. For example: GOOGLE_API_KEY=\"your_api_key_here\"");
}


export const ai = genkit({
  plugins: [googleAI()],
  model: 'googleai/gemini-2.0-flash',
});
