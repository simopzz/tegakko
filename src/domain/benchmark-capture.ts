import type { Attempt } from './attempt';
import { CARDS } from './cards';
import type { Stroke } from './ink';

export type BenchmarkVerdict = 'MATCH' | 'MISMATCH' | 'UNCLEAR';
export type CaptureTaskKind = 'match' | 'near-miss' | 'unclear';

export interface CaptureTarget {
  cardId: string;
  nearMiss: string;
}

export interface CaptureTask extends CaptureTarget {
  id: string;
  kind: CaptureTaskKind;
  repeat: number;
}

export interface CaptureDraft {
  id: 'active';
  createdAt: string;
  updatedAt: string;
  taskIndex: number;
  attempts: Attempt[];
  labels: Record<string, BenchmarkVerdict>;
  activeStrokes: Stroke[];
  activeTimeToFirstStrokeMs: number | null;
}

// Prioritised from the December model run: the first five had repeated
// false accepts on missed ink; the remaining cards include repeated false
// rejects or cross-model disagreement. The near-miss pairs make the gold
// MISMATCH label known in advance rather than guessed from selfGrade.
const TARGETS: readonly CaptureTarget[] = [
  { cardId: 'り:hiragana', nearMiss: 'い' },
  { cardId: 'へ:hiragana', nearMiss: 'ヘ' },
  { cardId: 'ヘ:katakana', nearMiss: 'へ' },
  { cardId: 'ノ:katakana', nearMiss: 'ソ' },
  { cardId: 'ヌ:katakana', nearMiss: 'ス' },
  { cardId: 'キヤ:katakana', nearMiss: 'キャ' },
  { cardId: 'チヨ:katakana', nearMiss: 'チョ' },
  { cardId: 'ン:katakana', nearMiss: 'ソ' },
  { cardId: 'し:hiragana', nearMiss: 'つ' },
  { cardId: 'げ:hiragana', nearMiss: 'け' },
  { cardId: 'ヒョ:katakana', nearMiss: 'ビョ' },
  { cardId: 'ヲ:katakana', nearMiss: 'オ' },
  { cardId: 'ト:katakana', nearMiss: 'ド' },
  { cardId: 'ヒ:katakana', nearMiss: 'ビ' },
  { cardId: 'ニョ:katakana', nearMiss: 'ニュ' },
  { cardId: 'ミョ:katakana', nearMiss: 'ミユ' },
];

export const CAPTURE_TARGETS: readonly CaptureTarget[] = Object.freeze(
  TARGETS.filter((target) => CARDS.some((card) => card.cardId === target.cardId)),
);

export const CAPTURE_TASKS: readonly CaptureTask[] = Object.freeze(
  CAPTURE_TARGETS.flatMap((target) => [
    { ...target, id: `${target.cardId}:match:1`, kind: 'match' as const, repeat: 1 },
    { ...target, id: `${target.cardId}:near-miss`, kind: 'near-miss' as const, repeat: 1 },
    { ...target, id: `${target.cardId}:unclear`, kind: 'unclear' as const, repeat: 1 },
    { ...target, id: `${target.cardId}:match:2`, kind: 'match' as const, repeat: 2 },
  ]),
);

export function newCaptureDraft(now: Date = new Date()): CaptureDraft {
  const timestamp = now.toISOString();
  return {
    id: 'active',
    createdAt: timestamp,
    updatedAt: timestamp,
    taskIndex: 0,
    attempts: [],
    labels: {},
    activeStrokes: [],
    activeTimeToFirstStrokeMs: null,
  };
}

export function verdictForTask(kind: CaptureTaskKind): BenchmarkVerdict {
  if (kind === 'match') return 'MATCH';
  if (kind === 'near-miss') return 'MISMATCH';
  return 'UNCLEAR';
}

export function selfGradeForVerdict(verdict: BenchmarkVerdict): Attempt['selfGrade'] {
  return verdict === 'MATCH' ? 'correct' : 'incorrect';
}
