'use server';

import { ai, runWithGeminiFallback } from '@/ai/genkit';
import { z } from 'genkit';

const ExtractRummyScoresInputSchema = z.object({
  pageDataUris: z
    .array(z.string())
    .min(1)
    .max(10)
    .describe('Ordered array of score sheet page photos (Page 1, Page 2, ...) as data URIs.'),
  targetScore: z.number().min(50).max(10000).default(500),
  player1Hint: z.string().optional(),
  player2Hint: z.string().optional(),
});

export type ExtractRummyScoresInput = z.infer<typeof ExtractRummyScoresInputSchema>;

const ExtractedRummyRoundSchema = z.object({
  p1: z.number().describe('Per-hand score delta for Player 1 (can be negative, 0, or positive).'),
  p2: z.number().describe('Per-hand score delta for Player 2 (can be negative, 0, or positive).'),
  note: z.string().optional().describe('Optional note (e.g., "Page 2" or "Rummy!").'),
});

const ExtractedRummyGameSchema = z.object({
  label: z.string().describe('Short label such as "Game 1" or "Current Game (Page 3)".'),
  status: z.enum(['completed', 'active']).describe('Whether this game reached the target score / ended, or is still in progress.'),
  rounds: z.array(ExtractedRummyRoundSchema).describe('Chronological per-hand score deltas for this game.'),
});

const ExtractRummyScoresOutputSchema = z.object({
  player1Name: z.string().describe('Detected name/initial for Player 1 column (left column).'),
  player2Name: z.string().describe('Detected name/initial for Player 2 column (right column).'),
  detectedFormat: z
    .enum(['running-totals', 'hand-deltas', 'mixed'])
    .describe('Whether the handwritten sheet wrote running cumulative totals, per-hand points, or both.'),
  summary: z.string().describe('Brief 1-sentence summary of what was read across the pages.'),
  games: z.array(ExtractedRummyGameSchema).describe('Ordered list of games extracted across all pages.'),
});

export type ExtractRummyScoresOutput = z.infer<typeof ExtractRummyScoresOutputSchema>;

export async function extractRummyScoresFromPages(
  input: ExtractRummyScoresInput
): Promise<ExtractRummyScoresOutput> {
  const parsed = ExtractRummyScoresInputSchema.parse(input);

  const playerHintLine =
    parsed.player1Hint || parsed.player2Hint
      ? `Expected players (if names or initials match): Player 1 = "${parsed.player1Hint || 'Player 1'}", Player 2 = "${parsed.player2Hint || 'Player 2'}".`
      : '';

  const instruction = `You are an expert at reading handwritten and printed 2-player Rummy score sheets, including score pads that span MULTIPLE pages in chronological order.

You are given ${parsed.pageDataUris.length} page(s) in chronological order (Page 1 to Page ${parsed.pageDataUris.length}).
Target score to win a game is ${parsed.targetScore} points.
${playerHintLine}

CRITICAL RULES FOR ACCURATE EXTRACTION:
1. Identify the two player columns (Player 1 on the left, Player 2 on the right). Keep column order consistent across all pages even if headers aren't repeated on later pages.
2. Recognize how Rummy players write scores on paper:
   - Often people write a small hand score (e.g., "+45", "-15", "60") AND a running cumulative total underneath a horizontal line (e.g., "45", "110", "170", ...).
   - NEVER double-count both the delta AND the running total! Always output ONLY the per-hand delta scores (\`p1\`, \`p2\`) so that summing \`rounds\` equals the exact final running total shown on the page.
   - If the sheet ONLY shows running cumulative totals (e.g., 55 -> 120 -> 195), subtract consecutive rows to produce the per-hand deltas (55, 65, 75).
   - Negative scores (e.g., -15, -25) are normal in 500 Rummy—preserve the minus sign!
3. Handle multi-page games carefully:
   - If a game continues from the bottom of Page 1 onto the top of Page 2 (running totals keep increasing toward ${parsed.targetScore}), stitch those rounds into the SAME game!
   - If a horizontal double-line, circle, "W", star, or reset back near 0 indicates a new game started (or a player reached/exceeded ${parsed.targetScore}), start a new entry in \`games\`.
   - Mark games that reached ${parsed.targetScore} (or clearly ended with a winner circled/underlined) as \`"completed"\`.
   - If the final game at the bottom of the last page has NOT reached ${parsed.targetScore} and appears ongoing, mark it as \`"active"\`.
4. Ignore crossed-out arithmetic mistakes and use the corrected number.
5. Be honest and clean—only return actual games/rounds visible on the pages.`;

  const promptParts: Array<{ text: string } | { media: { url: string } }> = [
    { text: instruction },
  ];

  parsed.pageDataUris.forEach((dataUri, idx) => {
    promptParts.push({ text: `--- Page ${idx + 1} of ${parsed.pageDataUris.length} ---` });
    promptParts.push({ media: { url: dataUri } });
  });

  const response = await runWithGeminiFallback('extractRummyScores', (model) =>
    ai.generate({
      model,
      prompt: promptParts,
      output: { schema: ExtractRummyScoresOutputSchema },
    })
  );

  if (!response.output) {
    throw new Error('Could not read any Rummy scores from the uploaded pages. Try clearer lighting or closer photos.');
  }

  return response.output;
}
