import type { Stroke } from '../../domain/ink';
import { pressureToWidth } from '../../domain/ink';

/** Makes the raster sent to the same-origin grader from the exact stored ink.
 * It contains only the learner's marks on a plain background, never app UI. */
export function renderStrokesForGrading(strokes: readonly Stroke[], cellCount: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, cellCount) * 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas rendering is unavailable.');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#16251f';
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;
    context.beginPath();
    context.lineWidth = Math.max(2, pressureToWidth(stroke.points[0]!.pressure, stroke.widthPreset) * 1.5);
    const first = stroke.points[0]!;
    context.moveTo(first.x * canvas.width, first.y * canvas.height);
    for (const point of stroke.points.slice(1)) context.lineTo(point.x * canvas.width, point.y * canvas.height);
    context.stroke();
  }
  return canvas.toDataURL('image/png');
}
