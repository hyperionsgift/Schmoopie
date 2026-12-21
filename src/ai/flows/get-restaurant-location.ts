'use server';
/**
 * @fileOverview This file defines a Genkit flow to find the location of a restaurant.
 *
 * - getRestaurantLocation - A function that gets the city and state of a restaurant.
 * - GetRestaurantLocationInput - The input type for the function.
 * - GetRestaurantLocationOutput - The return type for the function.
 */

import {ai, runWithGeminiFallback} from '@/ai/genkit';
import {z} from 'genkit';

const GetRestaurantLocationInputSchema = z.object({
  venueName: z.string().describe('The name of the restaurant.'),
});
export type GetRestaurantLocationInput = z.infer<typeof GetRestaurantLocationInputSchema>;

const GetRestaurantLocationOutputSchema = z.object({
  locationCity: z.string().describe('The city where the restaurant is located.'),
  locationState: z.string().describe('The state or province abbreviation.'),
});
export type GetRestaurantLocationOutput = z.infer<typeof GetRestaurantLocationOutputSchema>;

export async function getRestaurantLocation(input: GetRestaurantLocationInput): Promise<GetRestaurantLocationOutput> {
  return getRestaurantLocationFlow(input);
}

const prompt = ai.definePrompt({
  name: 'getRestaurantLocationPrompt',
  input: {schema: GetRestaurantLocationInputSchema},
  output: {schema: GetRestaurantLocationOutputSchema},
  prompt: `You are an expert restaurant database. Given the name of a restaurant, identify its most likely city and state.
  
  If it's a famous, unique restaurant (e.g., "The French Laundry"), provide its specific location.
  If it's a chain (e.g., "Cheesecake Factory"), provide the location of a major, well-known branch, like the one in a large city.
  
  Restaurant Name: "{{venueName}}"
  
  Return the result in the specified JSON format.`,
});

const getRestaurantLocationFlow = ai.defineFlow(
  {
    name: 'getRestaurantLocationFlow',
    inputSchema: GetRestaurantLocationInputSchema,
    outputSchema: GetRestaurantLocationOutputSchema,
  },
  async input => {
    const {output} = await runWithGeminiFallback('getRestaurantLocation', (model) =>
      prompt(input, { model })
    );
    if (!output) {
      throw new Error('Could not identify a location for this restaurant.');
    }
    return output;
  }
);
