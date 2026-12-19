import { getLlmCallerPublicId, runWithLlmCaller } from './llm-caller-context';

describe('llm caller context', () => {
  const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

  it('has no caller outside any context', () => {
    expect(getLlmCallerPublicId()).toBeNull();
  });

  it('exposes the caller inside the context, across awaits', async () => {
    const seen = await runWithLlmCaller('user-1', async () => {
      await tick();
      return getLlmCallerPublicId();
    });

    expect(seen).toBe('user-1');
    expect(getLlmCallerPublicId()).toBeNull();
  });

  it('returns what the callback returns, sync or async', async () => {
    expect(runWithLlmCaller('u', () => 42)).toBe(42);
    await expect(
      runWithLlmCaller('u', () => Promise.resolve('x')),
    ).resolves.toBe('x');
  });

  it('keeps parallel contexts apart', async () => {
    const read = (id: string, delay: number) =>
      runWithLlmCaller(id, async () => {
        await new Promise((resolve) => setTimeout(resolve, delay));
        return getLlmCallerPublicId();
      });

    await expect(Promise.all([read('a', 5), read('b', 1)])).resolves.toEqual([
      'a',
      'b',
    ]);
  });

  it('lets an explicit null hide an outer caller', () => {
    const inner = runWithLlmCaller('outer', () =>
      runWithLlmCaller(null, () => getLlmCallerPublicId()),
    );

    expect(inner).toBeNull();
  });
});
