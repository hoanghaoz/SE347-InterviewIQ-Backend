export type LlmModelPrice = {
  inputUsdPerMillion: number;
  outputUsdPerMillion: number;
};

/**
 * Standard paid-tier list prices in USD per 1M tokens, checked 2026-12-19.
 * A model missing here is reported as unpriced; never add a guessed price.
 *
 * - gemini-3.8-flash: https://ai.google.dev/gemini-api/docs/pricing
 *   $0.75 in / $3.75 out through 2026-12-31. The page announces $1.50 / $7.50
 *   from 2027-01-01: UPDATE THIS ENTRY on that date.
 * - deepseek-flash: https://api-docs.deepseek.com/quick_start/pricing
 *   Peak rate (cache miss input $0.30, output $1.20); off-peak is half, so this
 *   is an upper bound.
 * - openai/gpt-oss-120b (Groq): NOT listed, its price was not verifiable on the
 *   official page (https://groq.com/pricing) on this date.
 */
export const LLM_PRICES: Record<string, LlmModelPrice> = {
  'gemini-3.8-flash': { inputUsdPerMillion: 0.75, outputUsdPerMillion: 3.75 },
  'deepseek-flash': { inputUsdPerMillion: 0.3, outputUsdPerMillion: 1.2 },
};

export function estimateCostUsd(
  model: string | null,
  inputTokens: number | null,
  outputTokens: number | null,
  prices: Record<string, LlmModelPrice> = LLM_PRICES,
): number | null {
  if (model === null || !Object.hasOwn(prices, model)) return null;
  const price = prices[model];
  return (
    ((inputTokens ?? 0) * price.inputUsdPerMillion) / 1e6 +
    ((outputTokens ?? 0) * price.outputUsdPerMillion) / 1e6
  );
}
