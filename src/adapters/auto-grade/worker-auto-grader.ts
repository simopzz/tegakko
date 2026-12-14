import { err, ok, type Result } from '../../domain/result';
import type { AutoGradeVerdict } from '../../domain/attempt';
import type { AutoGradeResult, AutoGrader } from '../../ports/auto-grader';

interface WorkerReply {
  status?: unknown;
  verdict?: unknown;
  read?: unknown;
  evaluator?: { provider?: unknown; model?: unknown; version?: unknown };
  reason?: unknown;
}

const VERDICTS: readonly AutoGradeVerdict[] = ['match', 'mismatch', 'unclear'];
export class WorkerAutoGrader implements AutoGrader {
  // Wrapped, not stored bare: `this.request(...)` would call fetch with the
  // grader as `this`, which browsers reject as an illegal invocation.
  constructor(private readonly request: typeof fetch = (input, init) => fetch(input, init)) {}

  async grade(grapheme: string, imageDataUrl: string): Promise<Result<AutoGradeResult>> {
    try {
      const response = await this.request('/api/grade', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ grapheme, imageDataUrl }),
      });
      const reply = await response.json() as WorkerReply;
      if (!response.ok || reply.status !== 'graded') {
        return err(new Error(typeof reply.reason === 'string' ? reply.reason : 'The handwriting check is unavailable. Grade yourself for now.'));
      }
      const evaluator = reply.evaluator;
      if (!VERDICTS.includes(reply.verdict as AutoGradeVerdict)
        || (reply.read !== null && typeof reply.read !== 'string')
        || !evaluator || typeof evaluator.provider !== 'string'
        || typeof evaluator.model !== 'string' || typeof evaluator.version !== 'string') {
        return err(new Error('The handwriting check returned an unreadable result. Grade yourself for now.'));
      }
      return ok({
        evaluation: {
          verdict: reply.verdict as AutoGradeVerdict,
          strokeOrder: 'unavailable',
          evaluator: { provider: evaluator.provider, model: evaluator.model, version: evaluator.version },
        },
        read: reply.read as string | null,
      });
    } catch {
      return err(new Error('The handwriting check could not connect. Grade yourself for now.'));
    }
  }
}
