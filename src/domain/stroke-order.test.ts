import { describe, expect, it } from 'vitest';
import type { Stroke } from './ink';
import { KANA_CARDS } from './kana-cards';
import { KANA_REFERENCE_STROKES } from './kana-reference-strokes';
import {
  evaluateStrokeOrder,
  expectedStrokeCount,
  expectedStrokePaths,
} from './stroke-order';

/** Ink a learner would leave by tracing `paths` (cell units, as
 * `expectedStrokePaths` returns them) on a row of `cells` cells: ink is
 * stored row-relative, so x shrinks by the cell count. */
function trace(paths: readonly (readonly [number, number])[][], cells: number): Stroke[] {
  return paths.map((path) => ({
    widthPreset: 'expressive',
    points: path.map(([x, y]) => ({ x: x / cells, y, pressure: 0.5 })),
  }));
}

function referenceInk(grapheme: string): Stroke[] {
  return trace(expectedStrokePaths(grapheme)!, [...grapheme].length);
}

/** A seeded uniform draw in [-1, 1), so a wobbled trace is the same on
 * every run. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state / 2147483647) * 2 - 1;
  };
}

/** A learner's realistic, imperfect trace of `grapheme`: each stroke shifted
 * by up to ±0.05 cell and each point jittered by up to ±0.03 cell more. */
function wobbledInk(grapheme: string, random: () => number): Stroke[] {
  const paths = expectedStrokePaths(grapheme)!.map((path) => {
    const shiftX = random() * 0.05;
    const shiftY = random() * 0.05;
    return path.map(([x, y]) => [x + shiftX + random() * 0.03, y + shiftY + random() * 0.03] as [number, number]);
  });
  return trace(paths, [...grapheme].length);
}

const CATALOGUE_KANA = [...new Set(KANA_CARDS.map((card) => card.grapheme))];

/** `ink` with pen strokes `stroke` and `stroke + 1` (1-based) written in
 * each other's place. */
function swapped(ink: Stroke[], stroke: number): Stroke[] {
  const result = [...ink];
  [result[stroke - 1], result[stroke]] = [result[stroke]!, result[stroke - 1]!];
  return result;
}

describe('evaluateStrokeOrder', () => {
  it('reports an unavailable hint when no ink was drawn', () => {
    expect(evaluateStrokeOrder('あ', [])).toBe('unavailable');
  });

  it('reports a stroke-count mismatch without changing grapheme grading', () => {
    expect(evaluateStrokeOrder('あ', [{ widthPreset: 'expressive', points: [{ x: 0.5, y: 0.5, pressure: 0.5 }] }])).toBe('mismatch');
  });

  it('does not make a hint available for non-kana graphemes', () => {
    expect(evaluateStrokeOrder('学', [{ widthPreset: 'expressive', points: [{ x: 0.5, y: 0.5, pressure: 0.5 }] }])).toBe('unavailable');
  });

  it.each(['あ', 'き', 'ぬ', 'ア'])('matches a correctly written %s', (grapheme) => {
    expect(evaluateStrokeOrder(grapheme, referenceInk(grapheme))).toBe('match');
  });

  it.each(['きゃ', 'キャ', 'しょ'])('matches a correctly written yoon %s', (grapheme) => {
    expect(evaluateStrokeOrder(grapheme, referenceInk(grapheme))).toBe('match');
  });

  it('matches every kana in the catalogue traced exactly', () => {
    expect(CATALOGUE_KANA).toHaveLength(208);
    const mismatched = CATALOGUE_KANA.filter((grapheme) => evaluateStrokeOrder(grapheme, referenceInk(grapheme)) !== 'match');
    expect(mismatched).toEqual([]);
  });

  it('matches every kana in the catalogue traced with a realistic wobble', () => {
    const random = seededRandom(1);
    const mismatched = CATALOGUE_KANA.flatMap((grapheme) => Array.from({ length: 5 }, () => grapheme))
      .filter((grapheme) => evaluateStrokeOrder(grapheme, wobbledInk(grapheme, random)) !== 'match');
    expect(mismatched).toEqual([]);
  });

  // Some swaps leave the ink geometrically almost unchanged, so the hint
  // cannot tell them apart from a wobbly correct trace, and calling them
  // wrong would also flag honest wobble. Both dakuten marks are the same
  // short tick, and the two inner strokes of a half-size ョ are two short
  // parallel bars a few hundredths of a cell apart.
  it.each([
    ['が', 4],
    ['ぎ', 5],
    ['ず', 3],
    ['キョ', 4],
    ['キョ', 5],
  ])('accepts %s with near-identical strokes %i and the next one swapped', (grapheme, stroke) => {
    expect(evaluateStrokeOrder(grapheme, swapped(referenceInk(grapheme), stroke))).toBe('match');
  });

  it('rejects the right strokes written upside down', () => {
    const flipped = referenceInk('あ').map((stroke) => ({
      ...stroke,
      points: stroke.points.map((point) => ({ ...point, y: 1 - point.y })),
    }));
    expect(evaluateStrokeOrder('あ', flipped)).toBe('mismatch');
  });

  it('rejects the right strokes written in reverse order', () => {
    expect(evaluateStrokeOrder('き', referenceInk('き').reverse())).toBe('mismatch');
  });

  // One wrong stroke must not be diluted by the right strokes around it:
  // a grapheme with more strokes must not be more forgiving.
  it.each([
    ['き', 1],
    ['き', 2],
    ['な', 1],
    ['ネ', 3],
    ['が', 1],
    ['ぎゃ', 1],
    ['キ', 1],
    ['キャ', 4],
  ])('rejects %s with stroke %i and the next one swapped', (grapheme, stroke) => {
    expect(evaluateStrokeOrder(grapheme, swapped(referenceInk(grapheme), stroke))).toBe('mismatch');
  });
});

describe('expectedStrokeCount', () => {
  it.each([
    ['あ', 3],
    ['ぬ', 2],
    ['き', 4],
    ['る', 1],
    ['きゃ', 7],
    ['キャ', 5],
  ])('counts pen strokes, not split SVG paths: %s has %i', (grapheme, count) => {
    expect(expectedStrokeCount(grapheme)).toBe(count);
  });

  it('is unavailable for a grapheme without reference data', () => {
    expect(expectedStrokeCount('学')).toBeNull();
  });
});

describe('expectedStrokePaths', () => {
  it('provides one numbered path per pen stroke of a yoon', () => {
    const paths = expectedStrokePaths('きゃ');
    expect(paths).toHaveLength(expectedStrokeCount('きゃ')!);
    expect(paths?.every((path) => path.length >= 2)).toBe(true);
  });

  it('draws kana the right way up: あ starts with its top bar', () => {
    const [firstStroke] = expectedStrokePaths('あ')!;
    expect(firstStroke!.every(([, y]) => y < 0.4)).toBe(true);
  });

  it('places a yoon\'s small kana at half size, centred in its own cell', () => {
    const small = expectedStrokePaths('きゃ')!.slice(expectedStrokeCount('き')!).flat();
    const xs = small.map(([x]) => x);
    const ys = small.map(([, y]) => y);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(1.25);
    expect(Math.max(...xs)).toBeLessThanOrEqual(1.75);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0.25);
    expect(Math.max(...ys)).toBeLessThanOrEqual(0.75);
  });

  it('keeps a full-size kana in its own cell', () => {
    const big = expectedStrokePaths('きゃ')!.slice(0, expectedStrokeCount('き')!).flat();
    expect(big.every(([x]) => x >= 0 && x <= 1)).toBe(true);
  });

  it('is unavailable for a grapheme without reference data', () => {
    expect(expectedStrokePaths('学')).toBeNull();
  });
});

describe('KANA_REFERENCE_STROKES', () => {
  it('is frozen all the way down, so no caller can corrupt the shared reference', () => {
    expect(Object.isFrozen(KANA_REFERENCE_STROKES)).toBe(true);
    for (const strokes of Object.values(KANA_REFERENCE_STROKES)) {
      expect(Object.isFrozen(strokes)).toBe(true);
      for (const stroke of strokes) {
        expect(Object.isFrozen(stroke)).toBe(true);
        for (const point of stroke) expect(Object.isFrozen(point)).toBe(true);
      }
    }
  });
});
