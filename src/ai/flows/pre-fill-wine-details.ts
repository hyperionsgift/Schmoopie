// src/ai/flows/pre-fill-wine-details.ts
'use server';
/**
 * @fileOverview This file defines a Genkit flow to pre-fill wine details from a photo.
 *
 * - preFillWineDetails - A function that handles the process of extracting wine details from a photo.
 * - PreFillWineDetailsInput - The input type for the preFillWineDetails function.
 * - PreFillWineDetailsOutput - The return type for the preFillWineDetails function.
 */

import {ai, runWithGeminiFallback} from '@/ai/genkit';
import {z} from 'genkit';

const PreFillWineDetailsInputSchema = z.object({
  photoDataUri: z
    .string()
    .describe(
      "A photo of a wine bottle, as a data URI that must include a MIME type and use Base64 encoding. Expected format: 'data:<mimetype>;base64,<encoded_data>'."
    ),
});
export type PreFillWineDetailsInput = z.infer<typeof PreFillWineDetailsInputSchema>;

const PreFillWineDetailsOutputSchema = z.object({
  wineName: z.string().describe('The name of the wine (or varietal/cuvee if no specific name).'),
  winery: z.string().describe('The name of the winery or producer.'),
  vintage: z.string().describe('The 4-digit vintage year, or an empty string "" if non-vintage / not visible.'),
});
export type PreFillWineDetailsOutput = z.infer<typeof PreFillWineDetailsOutputSchema>;

export async function preFillWineDetails(input: PreFillWineDetailsInput): Promise<PreFillWineDetailsOutput> {
  return preFillWineDetailsFlow(input);
}

const prompt = ai.definePrompt({
  name: 'preFillWineDetailsPrompt',
  input: {schema: PreFillWineDetailsInputSchema},
  output: {schema: PreFillWineDetailsOutputSchema},
  prompt: `You are an AI assistant specialized in extracting wine details from images.

  Given a photo of a wine bottle, extract the wine name, winery, and vintage.

  Photo: {{media url=photoDataUri}}

  Output the wine name, winery, and vintage in the following JSON format:
  {
    "wineName": "<wine name>",
    "winery": "<winery name>",
    "vintage": "<vintage>"
  }`,
});

const preFillWineDetailsFlow = ai.defineFlow(
  {
    name: 'preFillWineDetailsFlow',
    inputSchema: PreFillWineDetailsInputSchema,
    outputSchema: PreFillWineDetailsOutputSchema,
  },
  async input => {
    const {output} = await runWithGeminiFallback('preFillWineDetails', (model) =>
      prompt(input, { model })
    );
    if (!output) {
      throw new Error('Could not extract wine details from the image.');
    }
    return output;
  }
);
