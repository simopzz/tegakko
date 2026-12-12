import { describe, expect, it } from 'vitest';
import type { Stroke } from './ink';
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
