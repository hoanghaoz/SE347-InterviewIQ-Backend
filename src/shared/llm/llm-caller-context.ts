import { AsyncLocalStorage } from 'node:async_hooks';

type LlmCaller = { readonly userPublicId: string | null };

const storage = new AsyncLocalStorage<LlmCaller>();

/** Runs `fn` so every LLM call inside it (across awaits) is attributed to this user. */
export function runWithLlmCaller<T>(
  userPublicId: string | null,
  fn: () => T,
): T {
  return storage.run({ userPublicId }, fn);
}

/** publicId of the user the current LLM call is made for; null outside any context. */
export function getLlmCallerPublicId(): string | null {
  return storage.getStore()?.userPublicId ?? null;
}
