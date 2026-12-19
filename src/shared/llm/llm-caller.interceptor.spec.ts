import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, Observable, of } from 'rxjs';
import { getLlmCallerPublicId } from './llm-caller-context';
import { LlmCallerInterceptor } from './llm-caller.interceptor';

describe('LlmCallerInterceptor', () => {
  const interceptor = new LlmCallerInterceptor();

  const httpContext = (user?: { sub: string }): ExecutionContext =>
    ({
      getType: () => 'http',
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    }) as unknown as ExecutionContext;

  /** A handler that reads the caller the way UsageRecordingLlmProvider will, after an await. */
  const readingHandler: CallHandler = {
    handle: () =>
      new Observable<string | null>((subscriber) => {
        void (async () => {
          await new Promise((resolve) => setTimeout(resolve, 1));
          subscriber.next(getLlmCallerPublicId());
          subscriber.complete();
        })();
      }),
  };

  it('runs the handler with the signed-in user (token sub) as the LLM caller', async () => {
    const result = await lastValueFrom(
      interceptor.intercept(httpContext({ sub: 'user-1' }), readingHandler),
    );

    expect(result).toBe('user-1');
  });

  it('runs the handler with no caller when the route has no user', async () => {
    const result = await lastValueFrom(
      interceptor.intercept(httpContext(undefined), readingHandler),
    );

    expect(result).toBeNull();
  });

  it('passes non-HTTP contexts through unchanged', async () => {
    const context = { getType: () => 'ws' } as unknown as ExecutionContext;
    const handler: CallHandler = { handle: () => of('untouched') };

    await expect(
      lastValueFrom(interceptor.intercept(context, handler)),
    ).resolves.toBe('untouched');
  });

  it('does not leak the caller after the request', async () => {
    await lastValueFrom(
      interceptor.intercept(httpContext({ sub: 'user-1' }), readingHandler),
    );

    expect(getLlmCallerPublicId()).toBeNull();
  });
});
