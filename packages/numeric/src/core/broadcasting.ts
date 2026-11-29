import { BroadcastingError } from '../errors';

export function broadcastShapes(...shapes: readonly (readonly number[])[]): number[] {
  let result: number[] = [];
  for (const shape of shapes) {
    result = broadcastTwo(result, shape);
  }
  return result;
}

function broadcastTwo(a: readonly number[], b: readonly number[]): number[] {
  const ndim = Math.max(a.length, b.length);
  const out = new Array<number>(ndim);
  for (let i = 0; i < ndim; i++) {
    const da = a.length - ndim + i >= 0 ? a[a.length - ndim + i] : 1;
    const db = b.length - ndim + i >= 0 ? b[b.length - ndim + i] : 1;
    if (da !== db && da !== 1 && db !== 1) {
      throw new BroadcastingError(`Cannot broadcast shapes [${a}] and [${b}]`, [a, b]);
    }
    out[i] = da === 1 ? db : da;
  }
  return out;
}

/** Strides for reading `shape` as if broadcast to `outShape` (0 = stretch). */
export function broadcastStrides(
  shape: readonly number[],
  strides: readonly number[],
  outShape: readonly number[]
): number[] {
  const ndim = outShape.length;
  const out = new Array<number>(ndim).fill(0);
  const offset = ndim - shape.length;
  for (let i = 0; i < shape.length; i++) {
    const oi = i + offset;
    out[oi] = shape[i] === 1 ? 0 : strides[i];
  }
  return out;
}
