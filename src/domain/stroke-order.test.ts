import { describe, expect, it } from 'vitest';
import { evaluateStrokeOrder, expectedStrokeCount, expectedStrokePaths } from './stroke-order';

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

  it('provides a numbered replay plan for each cell of a yoon grapheme', () => {
    expect(expectedStrokeCount('きゃ')).toBe(7);
    const paths = expectedStrokePaths('きゃ');
    expect(paths).toHaveLength(7);
    expect(paths?.every((path) => path.length >= 2)).toBe(true);
  });
});
