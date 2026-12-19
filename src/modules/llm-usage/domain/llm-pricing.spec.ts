import { estimateCostUsd, LLM_PRICES, type LlmModelPrice } from './llm-pricing';

describe('estimateCostUsd', () => {
  const prices: Record<string, LlmModelPrice> = {
    'model-a': { inputUsdPerMillion: 0.3, outputUsdPerMillion: 2.5 },
  };

  it('charges input and output tokens at their own per-million rate', () => {
    // 1_000_000 * 0.3 / 1e6 + 200_000 * 2.5 / 1e6 = 0.3 + 0.5
    expect(estimateCostUsd('model-a', 1_000_000, 200_000, prices)).toBeCloseTo(
      0.8,
      10,
    );
  });

  it('counts missing token numbers as zero', () => {
    expect(estimateCostUsd('model-a', null, 400_000, prices)).toBeCloseTo(
      1,
      10,
    );
    expect(estimateCostUsd('model-a', null, null, prices)).toBe(0);
  });

  it('returns null for a model without a known price, never a guess', () => {
    expect(estimateCostUsd('model-b', 10, 10, prices)).toBeNull();
  });

  it('returns null when there is no model (every vendor failed)', () => {
    expect(estimateCostUsd(null, 10, 10, prices)).toBeNull();
  });

  it('uses LLM_PRICES by default', () => {
    for (const [model, price] of Object.entries(LLM_PRICES)) {
      expect(price.inputUsdPerMillion).toBeGreaterThanOrEqual(0);
      expect(price.outputUsdPerMillion).toBeGreaterThanOrEqual(0);
      expect(estimateCostUsd(model, 1_000_000, 0)).toBeCloseTo(
        price.inputUsdPerMillion,
        10,
      );
    }
  });
});
