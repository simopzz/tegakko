import type { Stroke, StrokePoint } from './ink';
import referenceStrokes from './data/kana-reference-strokes.json';
import type { StrokeOrderVerdict } from './attempt';

type ReferencePoint = readonly [number, number];
type References = Record<string, ReferencePoint[][]>;
const REFERENCES = referenceStrokes as unknown as References;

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

/** Compares pen strokes to the licensed kana median centerlines. It is an
 * advisory signal only; callers must keep it separate from the self-grade. */
export function evaluateStrokeOrder(grapheme: string, strokes: readonly Stroke[]): StrokeOrderVerdict {
  if (strokes.length === 0) return 'unavailable';
  const chars = [...grapheme];
  const expected: ReferencePoint[][] = [];
  for (let index = 0; index < chars.length; index++) {
    const references = REFERENCES[chars[index]!];
    if (!references) return 'unavailable';
    for (const reference of references) {
      expected.push(reference.map(([x, y]) => [x / chars.length + index / chars.length, y]));
    }
  }
  if (strokes.length !== expected.length) return 'mismatch';
  const averageDistance = strokes.reduce(
    (sum, stroke, index) => sum + orderedDistance(stroke.points, expected[index]!),
    0,
  ) / strokes.length;
  return averageDistance <= 0.12 ? 'match' : 'mismatch';
}

export function expectedStrokeCount(grapheme: string): number | null {
  let count = 0;
  for (const char of grapheme) {
    const references = REFERENCES[char];
    if (!references) return null;
    count += references.length;
  }
  return count;
}

/** Expected median paths positioned in the writing row's normalized grid
 * space (one cell wide per grapheme code point), for the reference replay. */
export function expectedStrokePaths(grapheme: string): [number, number][][] | null {
  const chars = [...grapheme];
  const paths: [number, number][][] = [];
  for (let index = 0; index < chars.length; index++) {
    const references = REFERENCES[chars[index]!];
    if (!references) return null;
    for (const reference of references) paths.push(reference.map(([x, y]) => [x + index, y]));
  }
  return paths;
}
