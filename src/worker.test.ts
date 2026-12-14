import { afterEach, describe, expect, it, vi } from 'vitest';
import { KANA_CARDS } from './domain/kana-cards';
import { fetchHandler, StrictIpLimiter, type Env, type WorkerContext } from './worker';

function environment(): Env {
  return {
    ASSETS: { fetch: vi.fn(async () => new Response('asset')) },
    APP_RATE_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
    ANTHROPIC_API_KEY: 'test-key',
    RATE_LIMIT_HMAC_KEY: 'test-hmac-key',
  };
}

function context(): WorkerContext {
  return {
    exports: {
      StrictIpLimiter: {
        idFromName: vi.fn(() => ({})),
        get: vi.fn(() => ({ fetch: vi.fn(async () => Response.json({ allowed: true })) })),
      },
    },
  };
}

const validPayload = {
  grapheme: 'きゃ',
  imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l0sAAAAASUVORK5CYII=',
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the Worker grading contract', () => {
  it('rejects a cross-origin grading request before rate limiting or provider work', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal('fetch', fetch);
    const env = environment();
    // Construct the Worker request shape directly because happy-dom treats
    // Origin as a browser-controlled header when building a Request.
    const request = {
      url: 'https://app.test/api/grade',
      method: 'POST',
      headers: new Headers({
        'content-type': 'application/json',
        'CF-Connecting-IP': '192.0.2.3',
        Origin: 'https://other.test',
      }),
      text: async () => JSON.stringify(validPayload),
    } as Request;
    expect(request.headers.get('Origin')).toBe('https://other.test');
    const ctx = context();
    const response = await fetchHandler(request, env, ctx);
    expect(response.status).toBe(403);
    expect(env.APP_RATE_LIMITER.limit).not.toHaveBeenCalled();
    expect(ctx.exports.StrictIpLimiter.idFromName).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects malformed or unsupported input before contacting the provider', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal('fetch', fetch);
    const response = await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST', body: JSON.stringify({ grapheme: '学', imageDataUrl: validPayload.imageDataUrl }),
    }), environment(), context());
    expect(response.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('accepts every kana the app can prompt', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof globalThis.fetch>(async () => Response.json({ content: [{ type: 'text', text: '{"verdict":"match","read":null}' }] })));
    const rejected: string[] = [];
    for (const { grapheme } of KANA_CARDS) {
      const response = await fetchHandler(new Request('https://app.test/api/grade', {
        method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
        body: JSON.stringify({ ...validPayload, grapheme }),
      }), environment(), context());
      if (response.status !== 200) rejected.push(grapheme);
    }
    expect(KANA_CARDS).toHaveLength(208);
    expect(rejected).toEqual([]);
  });

  it('rejects base64 that is syntactically valid but not an image before contacting the provider', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal('fetch', fetch);
    const response = await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
      body: JSON.stringify({ ...validPayload, imageDataUrl: 'data:image/png;base64,bm90LWltYWdl' }),
    }), environment(), context());
    expect(response.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects a truncated PNG before contacting the provider', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal('fetch', fetch);
    const response = await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
      body: JSON.stringify({ ...validPayload, imageDataUrl: 'data:image/png;base64,iVBORw0KGgo=' }),
    }), environment(), context());
    expect(response.status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects a request over one MiB before provider evaluation', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal('fetch', fetch);
    const response = await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST', body: 'x'.repeat(1_048_577), headers: { 'content-type': 'application/json' },
    }), environment(), context());
    expect(response.status).toBe(413);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns a retryable rate-limit response before contacting the provider', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal('fetch', fetch);
    const env = environment();
    const ctx = context();
    env.APP_RATE_LIMITER.limit = vi.fn(async () => ({ success: false }));
    const response = await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
      body: JSON.stringify(validPayload),
    }), env, ctx);
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('60');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('returns only the parsed verdict and evaluator metadata', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ content: [{ type: 'text', text: '{"verdict":"mismatch","read":"め"}' }] }));
    vi.stubGlobal('fetch', fetch);
    const env = environment();
    const ctx = context();
    const response = await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
      body: JSON.stringify(validPayload),
    }), env, ctx);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      status: 'graded', verdict: 'mismatch', read: 'め',
      evaluator: { provider: 'anthropic', model: 'claude-opus-5-5', version: '1' },
    });
    expect(JSON.stringify(body)).not.toContain('confidence');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(ctx.exports.StrictIpLimiter.idFromName).toHaveBeenCalled();
    expect(ctx.exports.StrictIpLimiter.idFromName).not.toHaveBeenCalledWith('192.0.2.3');
  });

  it('maps a provider request aborted by the 10-second timeout to an unavailable response with no verdict', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(
      () => AbortSignal.abort(new DOMException('The operation timed out.', 'TimeoutError')),
    );
    const fetch = vi.fn<typeof globalThis.fetch>((_input, init) => new Promise((_resolve, reject) => {
      const signal = init?.signal;
      if (signal?.aborted) reject(signal.reason);
      else signal?.addEventListener('abort', () => reject(signal.reason));
    }));
    vi.stubGlobal('fetch', fetch);
    const response = await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
      body: JSON.stringify(validPayload),
    }), environment(), context());
    expect(timeout).toHaveBeenCalledWith(10_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(502);
    const body = await response.json();
    expect(body).toMatchObject({ status: 'unavailable' });
    expect(body).not.toHaveProperty('verdict');
    expect(body).not.toHaveProperty('read');
  });

  it('always uses Claude Opus 5.5 even when an obsolete model override is supplied', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ content: [{ type: 'text', text: '{"verdict":"match","read":null}' }] }));
    vi.stubGlobal('fetch', fetch);
    const env = { ...environment(), GRADE_MODEL: 'claude-3-haiku' };
    const ctx = context();
    const response = await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
      body: JSON.stringify(validPayload),
    }), env, ctx);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      evaluator: { provider: 'anthropic', model: 'claude-opus-5-5', version: '1' },
    });
    expect(JSON.parse(String((fetch.mock.calls[0]?.[1] as RequestInit).body)).model).toBe('claude-opus-5-5');
  });

  it('sends the provider no sampling parameters, which Claude Opus 5.5 rejects', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ content: [{ type: 'text', text: '{"verdict":"match","read":null}' }] }));
    vi.stubGlobal('fetch', fetch);
    await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
      body: JSON.stringify(validPayload),
    }), environment(), context());
    const sent = JSON.parse(String((fetch.mock.calls[0]?.[1] as RequestInit).body)) as Record<string, unknown>;
    expect(sent).not.toHaveProperty('temperature');
    expect(sent).not.toHaveProperty('top_p');
    expect(sent).not.toHaveProperty('top_k');
  });

  it('asks for low effort and leaves the always-on thinking room to finish the verdict', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ content: [{ type: 'text', text: '{"verdict":"match","read":null}' }] }));
    vi.stubGlobal('fetch', fetch);
    await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
      body: JSON.stringify(validPayload),
    }), environment(), context());
    const sent = JSON.parse(String((fetch.mock.calls[0]?.[1] as RequestInit).body)) as Record<string, unknown>;
    expect(sent.output_config).toEqual({ effort: 'low' });
    // A live low-effort check spent up to 262 tokens, thinking included.
    expect(sent.max_tokens).toBeGreaterThanOrEqual(1024);
    expect(sent).not.toHaveProperty('thinking');
  });

  it('logs only the HTTP status of a provider rejection, never its body or the key', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn<typeof globalThis.fetch>(async () => Response.json(
      { type: 'error', error: { type: 'invalid_request_error', message: 'temperature is deprecated for this model.' } },
      { status: 400 },
    )));
    const response = await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
      body: JSON.stringify(validPayload),
    }), environment(), context());
    expect(response.status).toBe(502);
    expect(warn).toHaveBeenCalledTimes(1);
    const logged = warn.mock.calls.flat().map(String).join(' ');
    expect(logged).toContain('400');
    expect(logged).not.toContain('deprecated');
    expect(logged).not.toContain('test-key');
  });

  it('tells a learner at the daily limit to retry when the oldest counted check leaves the 24-hour window', async () => {
    const now = 1_800_000_000_000;
    vi.spyOn(Date, 'now').mockReturnValue(now);
    const oldest = now - 86_400_000 + 1_234_567;
    let timestamps = [oldest, ...Array.from({ length: 99 }, (_, index) => now - index * 60_000)];
    const limiter = new StrictIpLimiter({
      storage: {
        transaction: async (callback) => callback({
          get: async <T>() => timestamps as T,
          put: async (_key, value) => { timestamps = value as number[]; },
        }),
      },
    });
    const fetch = vi.fn<typeof globalThis.fetch>();
    vi.stubGlobal('fetch', fetch);
    const ctx: WorkerContext = {
      exports: { StrictIpLimiter: { idFromName: vi.fn(() => ({})), get: vi.fn(() => limiter) } },
    };
    const response = await fetchHandler(new Request('https://app.test/api/grade', {
      method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '192.0.2.3' },
      body: JSON.stringify(validPayload),
    }), environment(), ctx);
    expect(response.status).toBe(429);
    expect(response.headers.get('retry-after')).toBe('1235');
    expect(await response.json()).toEqual({ status: 'unavailable', reason: 'Daily check limit reached. Try again later.' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('enforces a rolling limit of one hundred checks and prunes timestamps outside 24 hours', async () => {
    let timestamps: number[] = [];
    const limiter = new StrictIpLimiter({
      storage: {
        transaction: async (callback) => callback({
          get: async <T>() => timestamps as T,
          put: async (_key, value) => { timestamps = value as number[]; },
        }),
      },
    });
    const now = Date.now();
    for (let index = 0; index < 100; index++) {
      const response = await limiter.fetch(new Request('https://limiter/check', { method: 'POST', body: String(now + index) }));
      expect((await response.json()).allowed).toBe(true);
    }
    const denied = await limiter.fetch(new Request('https://limiter/check', { method: 'POST', body: String(now + 100) }));
    expect((await denied.json()).allowed).toBe(false);
    const afterWindow = await limiter.fetch(new Request('https://limiter/check', { method: 'POST', body: String(now + 86_400_101) }));
    expect((await afterWindow.json()).allowed).toBe(true);
    expect(timestamps.every((timestamp) => timestamp > now + 100 - 86_400_000)).toBe(true);
  });
});
