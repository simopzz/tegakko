import type { CaptureDraft } from '../domain/benchmark-capture';

/** Local, isolated storage for the prototype capture page. It never writes
 * into the learner's practice attempts, tallies, or sessions. */
export interface BenchmarkCaptureRepository {
  load(): Promise<CaptureDraft | null>;
  save(draft: CaptureDraft): Promise<void>;
  clear(): Promise<void>;
}
