import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { ErrorCode } from '../common/errorCode';
import { DeepSeekProvider } from './deepseek.provider';

const makeConfig = (values: Record<string, string>): ConfigService =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

interface SentRequest {
  url: string;
  init: RequestInit;
  body: {
    model: string;
    messages: { role: string; content: string }[];
    temperature?: number;
    max_tokens?: number;
    response_format?: unknown;
  };
}

describe('DeepSeekProvider', () => {
  let fetchMock: jest.SpyInstance;

  const sent = (call = 0): SentRequest => {
    const [url, init] = fetchMock.mock.calls[call] as [string, RequestInit];
    const body = JSON.parse(init.body as string) as SentRequest['body'];
    return { url, init, body };
  };

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    fetchMock = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('posts a chat completion with the key, system + user messages and maps text and usage', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        choices: [{ message: { content: 'hello' } }],
        usage: { prompt_tokens: 4, completion_tokens: 6 },
      }),
    );
    const provider = new DeepSeekProvider(
      makeConfig({ DEEPSEEK_API_KEY: 'ds-key' }),
    );

    const result = await provider.generateText({
      prompt: 'hi',
      systemPrompt: 'be brief',
      temperature: 0.2,
      maxOutputTokens: 100,
    });

    const request = sent();
    expect(request.url).toBe('https://api.deepseek.com/chat/completions');
    expect(request.init.method).toBe('POST');
    expect(request.init.headers).toMatchObject({
      Authorization: 'Bearer ds-key',
    });
    expect(request.init.signal).toBeInstanceOf(AbortSignal);
    expect(request.body).toEqual({
      model: 'deepseek-flash',
      messages: [
        { role: 'system', content: 'be brief' },
        { role: 'user', content: 'hi' },
      ],
      temperature: 0.2,
      max_tokens: 100,
    });
    expect(result._unsafeUnwrap()).toMatchObject({
      text: 'hello',
      provider: 'deepseek',
      model: 'deepseek-flash',
      usage: { inputTokens: 4, outputTokens: 6 },
    });
  });

  it('omits the system message when there is no system prompt', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ choices: [{ message: { content: 'x' } }] }),
    );
    const provider = new DeepSeekProvider(
      makeConfig({ DEEPSEEK_API_KEY: 'k' }),
    );

    await provider.generateText({ prompt: 'hi' });

    expect(sent().body.messages).toEqual([{ role: 'user', content: 'hi' }]);
  });

  it('uses DEEPSEEK_MODEL and DEEPSEEK_BASE_URL when set', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ choices: [{ message: { content: 'x' } }] }),
    );
    const provider = new DeepSeekProvider(
      makeConfig({
        DEEPSEEK_API_KEY: 'k',
        DEEPSEEK_MODEL: 'deepseek-v4-pro',
        DEEPSEEK_BASE_URL: 'https://api.deepseek.com/beta/',
      }),
    );

    const result = await provider.generateText({ prompt: 'hi' });

    expect(sent().url).toBe('https://api.deepseek.com/beta/chat/completions');
    expect(sent().body.model).toBe('deepseek-v4-pro');
    expect(result._unsafeUnwrap().model).toBe('deepseek-v4-pro');
  });

  it('enables JSON mode and puts the schema in the system prompt', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ choices: [{ message: { content: '{"a":1}' } }] }),
    );
    const provider = new DeepSeekProvider(
      makeConfig({ DEEPSEEK_API_KEY: 'k' }),
    );
    const schema = { type: 'object' };

    const result = await provider.generateJson<{ a: number }>({
      prompt: 'hi',
      systemPrompt: 'be brief',
      schema,
    });

    const { body } = sent();
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages[0].role).toBe('system');
    expect(body.messages[0].content).toContain('be brief');
    expect(body.messages[0].content).toContain('JSON');
    expect(body.messages[0].content).toContain(JSON.stringify(schema));
    expect(result._unsafeUnwrap().data).toEqual({ a: 1 });
  });

  it('does not call the API without an API key', async () => {
    const provider = new DeepSeekProvider(makeConfig({}));

    const result = await provider.generateText({ prompt: 'hi' });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result._unsafeUnwrapErr().code).toBe(ErrorCode.InternalServerError);
  });

  it.each([
    [429, ErrorCode.TooManyRequests],
    [400, ErrorCode.BadRequest],
    [503, ErrorCode.InternalServerError],
  ])('maps HTTP %i to %s', async (status, code) => {
    fetchMock.mockResolvedValue(jsonResponse({ error: 'nope' }, status));
    const provider = new DeepSeekProvider(
      makeConfig({ DEEPSEEK_API_KEY: 'k' }),
    );

    const result = await provider.generateText({ prompt: 'hi' });

    expect(result._unsafeUnwrapErr().code).toBe(code);
  });

  it('maps a timeout to InternalServerError so the fallback can take over', async () => {
    fetchMock.mockRejectedValue(
      new DOMException(
        'The operation was aborted due to timeout',
        'TimeoutError',
      ),
    );
    const provider = new DeepSeekProvider(
      makeConfig({ DEEPSEEK_API_KEY: 'k' }),
    );

    const result = await provider.generateText({ prompt: 'hi' });

    expect(result._unsafeUnwrapErr().code).toBe(ErrorCode.InternalServerError);
  });
});
