'use server';
/**
 * @fileOverview This file defines a Genkit flow to extract menu items from a photo.
 *
 * - extractMenuItems - A function that handles the process of extracting menu items from a photo.
 * - ExtractMenuItemsInput - The input type for the extractMenuItems function.
 * - ExtractMenuItemsOutput - The return type for the extractMenuItems function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const ExtractMenuItemsInputSchema = z.object({
  photoDataUri: z
    .string()
    .describe(
      "A photo of a menu, as a data URI that must include a MIME type and use Base64 encoding. Expected format: 'data:<mimetype>;base64,<encoded_data>'."
    ),
  itemType: z.enum(['food', 'cocktail']).describe('The type of items to extract from the menu.')
});
export type ExtractMenuItemsInput = z.infer<typeof ExtractMenuItemsInputSchema>;

const ExtractMenuItemsOutputSchema = z.object({
  items: z.array(z.string()).describe('A list of extracted menu item names.'),
});
export type ExtractMenuItemsOutput = z.infer<typeof ExtractMenuItemsOutputSchema>;

export async function extractMenuItems(input: ExtractMenuItemsInput): Promise<ExtractMenuItemsOutput> {
  return extractMenuItemsFlow(input);
}

const prompt = ai.definePrompt({
  name: 'extractMenuItemsPrompt',
  input: {schema: ExtractMenuItemsInputSchema},
  output: {schema: ExtractMenuItemsOutputSchema},
  prompt: `You are an AI assistant specialized in extracting item names from menus.

  Given a photo of a restaurant or bar menu, analyze the text. Identify and extract only the names of the {{itemType}} items on the menu.

  - Focus exclusively on the names of the dishes or drinks.
  - Exclude all prices, descriptions, ingredients, section headers (e.g., "Appetizers", "Main Courses", "Cocktails"), and any other non-item text.
  - If an item has a clear title, use that.
  - Do not invent or infer items that are not explicitly listed.

  Photo: {{media url=photoDataUri}}

  Return the items as a JSON object with a single key "items" containing a list of the extracted names.
  Example output: { "items": ["Espresso Martini", "Old Fashioned", "Margarita"] }`,
});


const extractMenuItemsFlow = ai.defineFlow(
  {
    name: 'extractMenuItemsFlow',
    inputSchema: ExtractMenuItemsInputSchema,
    outputSchema: ExtractMenuItemsOutputSchema,
  },
  async input => {
    const {output} = await prompt(input);
    return output!;
  }
);
