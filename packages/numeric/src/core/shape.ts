import { MemoryLimitError, ShapeError } from '../errors';

const MAX_ELEMENTS = 2 ** 31 - 1;

export function normalizeShape(shape: number | readonly number[]): number[] {
  const arr = typeof shape === 'number' ? [shape] : [...shape];
  for (const d of arr) {
    if (!Number.isInteger(d) || d < 0) {
      throw new ShapeError(`Invalid shape dimension: ${d}`);
    }
  }
  return arr;
}

export function shapeSize(shape: readonly number[]): number {
  let n = 1;
  for (const d of shape) {
    if (d === 0) return 0;
    const next = n * d;
    if (!Number.isSafeInteger(next) || next > MAX_ELEMENTS) {
      throw new MemoryLimitError(`Array size ${next} exceeds limit ${MAX_ELEMENTS}`);
    }
    n = next;
  }
  return n;
}

export function normalizeAxis(axis: number, ndim: number): number {
  const a = axis < 0 ? axis + ndim : axis;
  if (!Number.isInteger(a) || a < 0 || a >= ndim) {
    throw new ShapeError(`Axis ${axis} out of bounds for ndim ${ndim}`);
  }
  return a;
}

export function normalizeAxes(
  axes: number | readonly number[] | undefined,
  ndim: number
): number[] {
  if (axes === undefined) return Array.from({ length: ndim }, (_, i) => i);
  const list = typeof axes === 'number' ? [axes] : [...axes];
  const out = list.map((a) => normalizeAxis(a, ndim));
  if (new Set(out).size !== out.length) throw new ShapeError('Duplicate axes');
  return out.sort((a, b) => a - b);
}
