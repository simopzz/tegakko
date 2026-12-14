import type { AutoGradeEvaluation } from '../domain/attempt';
import type { Result } from '../domain/result';

export interface AutoGradeResult {
  evaluation: AutoGradeEvaluation;
  read: string | null;
}

export interface AutoGrader {
  grade(grapheme: string, imageDataUrl: string): Promise<Result<AutoGradeResult>>;
}
