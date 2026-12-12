import type { Stroke, StrokePoint } from './ink';
import referenceStrokes from './data/kana-reference-strokes.json';
import type { StrokeOrderVerdict } from './attempt';
import { SMALL_KANA } from './cards';

type ReferencePoint = readonly [number, number];
type References = Readonly<Record<string, readonly (readonly ReferencePoint[])[]>>;

function shapeError(path: string, expected: string): never {
  throw new Error(`${path}: expected ${expected}`);
}

function parsePoint(value: unknown, path: string): ReferencePoint {
  if (!Array.isArray(value) || value.length !== 2) shapeError(path, 'an [x, y] pair');
  const [x, y] = value as unknown[];
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
    shapeError(path, 'an [x, y] pair of finite numbers');
  }
  return Object.freeze([x, y] as const);
}

function parseStroke(value: unknown, path: string): readonly ReferencePoint[] {
  if (!Array.isArray(value) || value.length === 0) shapeError(path, 'a non-empty list of points');
  return Object.freeze(value.map((point, index) => parsePoint(point, `${path}[${index}]`)));
}

/** Checks the generated reference file's shape (kana -> strokes -> [x, y]
 * points) instead of asserting it, and freezes it all the way down like
 * KANJI_CARDS: shared module state that no caller may corrupt
 * (docs/agents/coding-standards.md rule 6). Throws naming the first bad
 * path, so a broken regeneration fails at load, not mid-drill. */
export function parseKanaReferences(input: unknown): References {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    shapeError('references', 'an object keyed by kana');
  }
  return Object.freeze(Object.fromEntries(
    Object.entries(input).map(([char, strokes]) => {
      const path = `references.${char}`;
      if (!Array.isArray(strokes)) shapeError(path, 'a list of strokes');
      return [char, Object.freeze(strokes.map((stroke, index) => parseStroke(stroke, `${path}[${index}]`)))];
    }),
  ));
}

const REFERENCES = parseKanaReferences(referenceStrokes);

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
    const references = REFERENCES[char];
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
  // the tolerance below is a fraction of one cell on both axes.
  const cells = [...grapheme].length;
  const averageDistance = strokes.reduce(
    (sum, stroke, index) => sum + orderedDistance(
      stroke.points.map((point) => ({ ...point, x: point.x * cells })),
      expected[index]!,
    ),
    0,
  ) / strokes.length;
  return averageDistance <= 0.12 ? 'match' : 'mismatch';
}

/** The learner's pen-stroke count for a grapheme, or null without
 * reference data. */
export function expectedStrokeCount(grapheme: string): number | null {
  return expectedStrokePaths(grapheme)?.length ?? null;
}
