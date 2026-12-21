
'use server';
/**
 * @fileOverview This file defines a Genkit flow to extract menu items from a photo.
 *
 * - extractMenuItems - A function that handles the process of extracting menu items from a photo.
 * - ExtractMenuItemsInput - The input type for the extractMenuItems function.
 * - ExtractMenuItemsOutput - The return type for the extractMenuItems function.
 */

import {ai, runWithGeminiFallback} from '@/ai/genkit';
import {z} from 'genkit';

const ExtractMenuItemsInputSchema = z.object({
  photoDataUri: z
    .string()
    .describe(
      "A photo of a menu, as a data URI that must include a MIME type and use Base64 encoding. Expected format: 'data:<mimetype>;base64,<encoded_data>'."
    ),
  itemType: z.enum(['cocktail', 'dish']).describe('The type of items to extract from the menu.')
});
export type ExtractMenuItemsInput = z.infer<typeof ExtractMenuItemsInputSchema>;

const MenuItemSchema = z.object({
  name: z.string().describe('The name of the menu item.'),
  description: z.string().optional().describe('The description of the menu item, if available.'),
});

const ExtractMenuItemsOutputSchema = z.object({
  items: z.array(MenuItemSchema).describe('A list of extracted menu items, each with a name and an optional description.'),
});
export type ExtractMenuItemsOutput = z.infer<typeof ExtractMenuItemsOutputSchema>;

export async function extractMenuItems(input: ExtractMenuItemsInput): Promise<ExtractMenuItemsOutput> {
  return extractMenuItemsFlow(input);
}

const prompt = ai.definePrompt({
  name: 'extractMenuItemsPrompt',
  input: {schema: ExtractMenuItemsInputSchema},
  output: {schema: ExtractMenuItemsOutputSchema},
  prompt: `You are an AI assistant specialized in extracting item names and their descriptions from menus.

  Given a photo of a restaurant or bar menu, analyze the text. For each {{itemType}} item, identify and extract its name and the description that follows it.

  - Focus exclusively on the names and descriptions of the dishes or drinks.
  - The name is typically in a bolder or larger font. The description is the text directly under or next to the name that details the ingredients or preparation.
  - Exclude all prices, section headers (e.g., "Appetizers", "Main Courses"), and any other non-item text.
  - If an item only has a name and no description, just return the name.
  - Do not invent or infer items that are not explicitly listed.

  Photo: {{media url=photoDataUri}}

  Return the items as a JSON object with a single key "items" containing a list of objects, where each object has a "name" and an optional "description".
  Example output: { "items": [ { "name": "Classic Burger", "description": "A juicy beef patty with lettuce, tomato, and our special sauce." }, { "name": "Espresso Martini" } ] }`,
});


const extractMenuItemsFlow = ai.defineFlow(
  {
    name: 'extractMenuItemsFlow',
    inputSchema: ExtractMenuItemsInputSchema,
    outputSchema: ExtractMenuItemsOutputSchema,
  },
  async input => {
    const {output} = await runWithGeminiFallback('extractMenuItems', (model) =>
      prompt(input, { model })
    );
    if (!output) {
      return { items: [] };
    }
    return output;
  }
);
