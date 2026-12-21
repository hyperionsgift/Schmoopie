'use server';
/**
 * @fileOverview This file defines a Genkit flow to determine a city and state from geographic coordinates.
 *
 * - getCityStateFromCoords - A function that handles the reverse geocoding process.
 * - GetCityStateFromCoordsInput - The input type for the function.
 * - GetCityStateFromCoordsOutput - The return type for the function.
 */

import {ai, runWithGeminiFallback} from '@/ai/genkit';
import {z} from 'genkit';

const GetCityStateFromCoordsInputSchema = z.object({
  latitude: z.number().describe('The latitude of the location.'),
  longitude: z.number().describe('The longitude of the location.'),
});
export type GetCityStateFromCoordsInput = z.infer<typeof GetCityStateFromCoordsInputSchema>;

const GetCityStateFromCoordsOutputSchema = z.object({
  city: z.string().describe('The city name.'),
  state: z.string().describe('The state or province name/abbreviation.'),
});
export type GetCityStateFromCoordsOutput = z.infer<typeof GetCityStateFromCoordsOutputSchema>;

export async function getCityStateFromCoords(input: GetCityStateFromCoordsInput): Promise<GetCityStateFromCoordsOutput> {
  return getCityStateFromCoordsFlow(input);
}

const prompt = ai.definePrompt({
  name: 'getCityStateFromCoordsPrompt',
  input: {schema: GetCityStateFromCoordsInputSchema},
  output: {schema: GetCityStateFromCoordsOutputSchema},
  prompt: `You are an expert geographer. Given the following latitude and longitude, identify the city and state.
  
  Latitude: {{latitude}}
  Longitude: {{longitude}}
  
  Return the result in the specified JSON format. For the state, provide its common abbreviation (e.g., CA for California, IL for Illinois).`,
});

const getCityStateFromCoordsFlow = ai.defineFlow(
  {
    name: 'getCityStateFromCoordsFlow',
    inputSchema: GetCityStateFromCoordsInputSchema,
    outputSchema: GetCityStateFromCoordsOutputSchema,
  },
  async input => {
    const {output} = await runWithGeminiFallback('getCityStateFromCoords', (model) =>
      prompt(input, { model })
    );
    if (!output) {
      throw new Error('Could not determine city and state from coordinates.');
    }
    return output;
  }
);
