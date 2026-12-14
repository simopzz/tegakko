import { KANA_CARDS } from './domain/kana-cards';

export interface RateBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export type DurableObjectId = object;
export interface DurableObjectStub { fetch(request: Request): Promise<Response> }
export interface DurableObjectNamespace {
  idFromName(name: string): DurableObjectId;
  get(id: DurableObjectId): DurableObjectStub;
}

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  APP_RATE_LIMITER: RateBinding;
  ANTHROPIC_API_KEY: string;
  RATE_LIMIT_HMAC_KEY: string;
}

/** The Worker's own Durable Object classes, reached through `ctx.exports`
 * rather than an env binding so that each Preview gets an isolated limiter
 * instead of sharing the deployed Worker's. */
export interface WorkerContext {
  exports: { StrictIpLimiter: DurableObjectNamespace };
}

const MAX_BODY_BYTES = 1_048_576;
// Rejects sampling parameters with a 400: no `temperature: 0` "for determinism".
const MODEL = 'claude-opus-5-5';
// The model always thinks, and thinking counts against `max_tokens`: keep it
// short and leave room, or the reply is cut off before its JSON.
const EFFORT = 'low';
const MAX_TOKENS = 1024;
const DAILY_LIMIT = 100;
const DAY_MS = 86_400_000;
const DAY_SECONDS = DAY_MS / 1000;
// The kana half of the app's catalog only: `domain/cards.ts` would pull the
// 2,211-card kanji catalog into the Worker bundle. A Set can't be frozen, so
// the type is what stops a caller mutating this shared module state
// (docs/agents/coding-standards.md rule 6).
const GRAPHEMES: ReadonlySet<string> = new Set(KANA_CARDS.map((card) => card.grapheme));

function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

function validImage(value: unknown): value is string {
  if (typeof value !== 'string' || value.length >= MAX_BODY_BYTES) return false;
  const match = value.match(/^data:(image\/(?:png|jpeg));base64,((?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?)$/);
  if (!match) return false;
  try {
    const bytes = Uint8Array.from(atob(match[2]!), (character) => character.charCodeAt(0));
    if (match[1] === 'image/png') {
      const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
      if (bytes.length < 8 || !signature.every((byte, index) => bytes[index] === byte)) return false;
      let offset = 8;
      let hasHeader = false;
      let hasImageData = false;
      while (offset + 12 <= bytes.length) {
        const chunkLength = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0);
        const chunkEnd = offset + 12 + chunkLength;
        if (chunkEnd > bytes.length) return false;
        const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
        if (!hasHeader) {
          if (type !== 'IHDR' || chunkLength !== 13) return false;
          hasHeader = true;
        }
        if (type === 'IDAT') hasImageData = true;
        if (type === 'IEND') return chunkLength === 0 && hasImageData && chunkEnd === bytes.length;
        offset = chunkEnd;
      }
      return false;
    }
    return bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8
      && bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
  } catch {
    return false;
  }
}

function decodeBase64DataUrl(dataUrl: string): { mediaType: string; data: string } {
  const [, mediaType = '', data = ''] = dataUrl.match(/^data:(image\/(?:png|jpeg));base64,(.*)$/) ?? [];
  return { mediaType, data };
}

async function hmacIp(ip: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(ip));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function enforceLimits(request: Request, env: Env, ctx: WorkerContext): Promise<Response | null> {
  const ip = request.headers.get('CF-Connecting-IP');
  if (!ip) return json({ status: 'unavailable', reason: 'The service could not verify this request.' }, 503);
  if (!env.RATE_LIMIT_HMAC_KEY) return json({ status: 'unavailable', reason: 'The service is not configured for privacy-safe abuse prevention.' }, 503);
  const approximate = await env.APP_RATE_LIMITER.limit({ key: ip });
  if (!approximate.success) return json({ status: 'unavailable', reason: 'Too many checks. Try again shortly.' }, 429, { 'retry-after': '60' });
  const digest = await hmacIp(ip, env.RATE_LIMIT_HMAC_KEY);
  const limiter = ctx.exports.StrictIpLimiter;
  const strict = await limiter.get(limiter.idFromName(digest)).fetch(
    new Request('https://limiter/check', { method: 'POST', body: String(Date.now()) }),
  );
  if (!strict.ok) return json({ status: 'unavailable', reason: 'The service could not check its usage limit.' }, 503);
  const result = await strict.json() as { allowed?: unknown; retryAfterSeconds?: unknown };
  if (result.allowed !== true) {
    // StrictIpLimiter already rounds to whole seconds; a reply without a wait
    // falls back to the longest one the rolling window can impose.
    const wait = typeof result.retryAfterSeconds === 'number' ? result.retryAfterSeconds : DAY_SECONDS;
    return json({ status: 'unavailable', reason: 'Daily check limit reached. Try again later.' }, 429, { 'retry-after': String(wait) });
  }
  return null;
}

/** A provider reply the Worker can't turn into a verdict; its message is safe to log. */
class UnusableReply extends Error {}

async function evaluate(imageDataUrl: string, grapheme: string, env: Env): Promise<Response> {
  if (!env.ANTHROPIC_API_KEY) return json({ status: 'unavailable', reason: 'The handwriting check is not configured.' }, 503);
  const { mediaType, data } = decodeBase64DataUrl(imageDataUrl);
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        'content-type': 'application/json',
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        output_config: { effort: EFFORT },
        system: 'You judge whether handwritten kana visually represents the expected grapheme. Ignore stroke order. Reply only JSON: {"verdict":"match"|"mismatch"|"unclear","read":string|null}. Use unclear if the image is ambiguous, incomplete, or does not show legible kana.',
        messages: [{ role: 'user', content: [
          { type: 'text', text: `Expected kana: ${grapheme}. Does the handwriting match this grapheme?` },
          { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
        ] }],
      }),
    });
    // The status alone: the provider's body may echo the request, and the
    // learner's handwriting stays out of the logs.
    if (!response.ok) {
      console.warn(`Grading provider answered HTTP ${response.status}`);
      return json({ status: 'unavailable', reason: response.status === 429 ? 'The handwriting service is busy. Grade yourself for now.' : 'The handwriting service could not check this attempt.' }, response.status === 429 ? 429 : 502, response.status === 429 ? { 'retry-after': '60' } : undefined);
    }
    const provider = await response.json() as { stop_reason?: unknown; content?: Array<{ type?: string; text?: string }> };
    const unusable = (what: string) => new UnusableReply(`${what} (stop_reason ${String(provider.stop_reason)})`);
    const text = provider.content?.find((block) => block.type === 'text')?.text;
    if (!text) throw unusable('no text');
    let parsed: { verdict?: unknown; read?: unknown };
    try {
      parsed = JSON.parse(text) as typeof parsed;
    } catch {
      throw unusable('not JSON');
    }
    if (!['match', 'mismatch', 'unclear'].includes(String(parsed.verdict))
      || (parsed.read !== null && typeof parsed.read !== 'string')) throw unusable('unexpected shape');
    return json({ status: 'graded', verdict: parsed.verdict, read: parsed.read, evaluator: { provider: 'anthropic', model: MODEL, version: '1' } });
  } catch (error) {
    // Our own description or the error's name: never the reply's text, which
    // reads the learner's handwriting, nor anything from the request.
    const why = error instanceof UnusableReply ? error.message : String((error as { name?: unknown } | null)?.name ?? 'unknown error');
    console.warn(`Grading provider check failed: ${why}`);
    return json({ status: 'unavailable', reason: 'The handwriting check timed out or returned an unreadable result. Grade yourself for now.' }, 502);
  }
}

export async function fetchHandler(request: Request, env: Env, ctx: WorkerContext): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== '/api/grade') return env.ASSETS.fetch(request);
  const origin = request.headers.get('Origin');
  if (origin !== null && origin !== url.origin) return json({ error: 'cross_origin_request' }, 403);
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { allow: 'POST' });
  if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) return json({ error: 'request_too_large' }, 413);
  let input: unknown;
  try {
    const body = await request.text();
    if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) return json({ error: 'request_too_large' }, 413);
    input = JSON.parse(body);
  } catch {
    return json({ error: 'invalid_json' }, 400);
  }
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return json({ error: 'invalid_request' }, 400);
  const body = input as Record<string, unknown>;
  if (typeof body.grapheme !== 'string' || !GRAPHEMES.has(body.grapheme) || !validImage(body.imageDataUrl)) {
    return json({ error: 'unsupported_or_malformed_request' }, 400);
  }
  const limitFailure = await enforceLimits(request, env, ctx);
  if (limitFailure) return limitFailure;
  return evaluate(body.imageDataUrl, body.grapheme, env);
}

export default { fetch: fetchHandler };

interface DurableStorage {
  transaction<T>(callback: (transaction: { get<T>(key: string): Promise<T | undefined>; put(key: string, value: unknown): Promise<void> }) => Promise<T>): Promise<T>;
}
interface DurableState { storage: DurableStorage }

/** Stores only HMAC-keyed timestamps, pruned on every request to retain no
 * per-address event after its rolling 24-hour limit window. */
export class StrictIpLimiter {
  constructor(private readonly state: DurableState) {}

  async fetch(request: Request): Promise<Response> {
    const now = Number(await request.text());
    const verdict = await this.state.storage.transaction(async (transaction) => {
      const saved = await transaction.get<number[]>('timestamps') ?? [];
      const active = saved.filter((timestamp) => timestamp > now - DAY_MS);
      if (active.length >= DAILY_LIMIT) {
        await transaction.put('timestamps', active);
        // The next check is allowed once the oldest counted one leaves the window.
        const oldest = Math.min(...active);
        return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + DAY_MS - now) / 1000)) };
      }
      active.push(now);
      await transaction.put('timestamps', active);
      return { allowed: true };
    });
    return json(verdict);
  }
}
