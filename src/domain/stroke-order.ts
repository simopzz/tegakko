import type { Stroke, StrokePoint } from './ink';
import { KANA_REFERENCE_STROKES, type ReferencePoint } from './kana-reference-strokes';
import type { StrokeOrderVerdict } from './attempt';
import { SMALL_KANA } from './cards';

function resample(points: readonly StrokePoint[] | readonly ReferencePoint[], count: number): [number, number][] {
  if (points.length === 0) return [];
  const xy = points.map((point) =>
    'x' in point ? [point.x, point.y] as [number, number] : [point[0], point[1]] as [number, number],
  );
  if (xy.length === 1) return Array.from({ length: count }, () => xy[0]!);
  const lengths: number[] = [];
  let total = 0;
  for (let i = 1; i < xy.length; i++) {
    const previous = xy[i - 1]!;
    const current = xy[i]!;
    total += Math.hypot(current[0] - previous[0], current[1] - previous[1]);
    lengths.push(total);
  }
  if (total === 0) return Array.from({ length: count }, () => xy[0]!);
  const samples: [number, number][] = [];
  for (let sample = 0; sample < count; sample++) {
    const target = (total * sample) / (count - 1);
    let segment = lengths.findIndex((length) => length >= target);
    if (segment < 0) segment = lengths.length - 1;
    const before = segment === 0 ? 0 : lengths[segment - 1]!;
    const segmentLength = lengths[segment]! - before;
    const ratio = segmentLength === 0 ? 0 : (target - before) / segmentLength;
    const a = xy[segment]!;
    const b = xy[segment + 1]!;
    samples.push([a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio]);
  }
  return samples;
}

function orderedDistance(ink: readonly StrokePoint[], reference: readonly ReferencePoint[]): number {
  const actual = resample(ink, 16);
  const expected = resample(reference, 16);
  if (actual.length === 0 || expected.length === 0) return Infinity;
  return actual.reduce((sum, point, index) => {
    const target = expected[index]!;
    return sum + Math.hypot(point[0] - target[0], point[1] - target[1]);
  }, 0) / actual.length;
}

/** Half size, centred: how genkouyoushi and the reference glyph
 * (`Drill.svelte` `.glyph--small`) show a small kana in its cell. */
const SMALL_KANA_SCALE = 0.5;

/** One median per pen stroke in cell units (x 0..N, y 0..1 down): the
 * preview draws and the hint scores this same geometry. */
export function expectedStrokePaths(grapheme: string): [number, number][][] | null {
  const chars = [...grapheme];
  const paths: [number, number][][] = [];
  for (let index = 0; index < chars.length; index++) {
    const char = chars[index]!;
    const references = KANA_REFERENCE_STROKES[char];
    if (!references) return null;
    const scale = SMALL_KANA.has(char) ? SMALL_KANA_SCALE : 1;
    for (const reference of references) {
      paths.push(reference.map(([x, y]) => [
        index + 0.5 + (x - 0.5) * scale,
        0.5 + (y - 0.5) * scale,
      ]));
    }
  }
  return paths;
}

/** Compares pen strokes to the licensed kana median centerlines. It is an
 * advisory signal only; callers must keep it separate from the self-grade. */
export function evaluateStrokeOrder(grapheme: string, strokes: readonly Stroke[]): StrokeOrderVerdict {
  if (strokes.length === 0) return 'unavailable';
  const expected = expectedStrokePaths(grapheme);
  if (!expected) return 'unavailable';
  if (strokes.length !== expected.length) return 'mismatch';
  // Ink is row-relative (0..1 across the row); stretch x into cell units so
  // the tolerance is a fraction of one cell on both axes.
  const cells = [...grapheme].length;
  // Each stroke is judged on its own: an average over all strokes would let
  // the right strokes dilute one in the wrong place.
  const withinTolerance = strokes.every((stroke, index) => orderedDistance(
    stroke.points.map((point) => ({ ...point, x: point.x * cells })),
    expected[index]!,
  ) <= STROKE_TOLERANCE);
  return withinTolerance ? 'match' : 'mismatch';
}

/** How far, in cells, one pen stroke may sit from its own reference stroke.
 * Picked from a sweep of the whole kana catalogue: an exact trace scores 0
 * and a ±0.03 jitter with a ±0.05 stroke shift at most 0.093; swapping two
 * neighbouring strokes scores 0.128 or more, except the swaps that are
 * geometrically near-invisible (the two dakuten marks, at most 0.115, and
 * the two inner strokes of a half-size ョ, at most 0.112), which pass. */
const STROKE_TOLERANCE = 0.12;

/** The learner's pen-stroke count for a grapheme, or null without
 * reference data. */
export function expectedStrokeCount(grapheme: string): number | null {
  return expectedStrokePaths(grapheme)?.length ?? null;
}
