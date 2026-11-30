/**
 * Indexing helpers.
 * - get / slice / row / column produce views when step=1 contiguous slice along axes allows it.
 * - boolean select always returns a copy (1-D).
 */
import { createTypedArray, type Scalar } from '../core/dtype';
import { NDArray } from '../core/ndarray';
import { ShapeError } from '../errors';

export type SliceSpec =
  number | [number | null, number | null] | [number | null, number | null, number | null];

function normalizeSlice(
  spec: SliceSpec,
  dim: number
): { start: number; stop: number; step: number; isIndex: boolean } {
  if (typeof spec === 'number') {
    const i = spec < 0 ? spec + dim : spec;
    if (!Number.isInteger(i) || i < 0 || i >= dim) {
      throw new ShapeError(`Index ${spec} out of bounds for size ${dim}`);
    }
    return { start: i, stop: i + 1, step: 1, isIndex: true };
  }
  const step = spec[2] ?? 1;
  if (!Number.isInteger(step) || step === 0)
    throw new ShapeError('slice step must be a nonzero integer');
  const low = step < 0 ? -1 : 0;
  const high = step < 0 ? dim - 1 : dim;
  const bound = (value: number | null, fallback: number): number => {
    if (value === null) return fallback;
    if (!Number.isInteger(value)) throw new ShapeError('slice endpoints must be integers');
    return Math.max(low, Math.min(high, value < 0 ? value + dim : value));
  };
  const start = bound(spec[0], step < 0 ? high : low);
  const stop = bound(spec[1], step < 0 ? low : high);
  return { start, stop, step, isIndex: false };
}

/** Multi-axis slice. Integer axes are dropped (NumPy basic indexing). */
export function slice(a: NDArray, ...specs: SliceSpec[]): NDArray {
  if (specs.length > a.ndim) throw new ShapeError('Too many slice indices');
  while (specs.length < a.ndim) specs.push([null, null]);

  const shape: number[] = [];
  const strides: number[] = [];
  let offset = a.offset;

  for (let ax = 0; ax < a.ndim; ax++) {
    const s = normalizeSlice(specs[ax], a.shape[ax]);
    offset += s.start * a.strides[ax];
    if (s.isIndex) continue;
    const len = Math.max(0, Math.ceil((s.stop - s.start) / s.step));
    shape.push(len);
    strides.push(a.strides[ax] * s.step);
  }

  return new NDArray({
    data: a.data,
    shape,
    strides,
    dtype: a.dtype,
    offset,
    ownsData: false,
  });
}

export function row(a: NDArray, i: number): NDArray {
  if (a.ndim < 1) throw new ShapeError('row() requires ndim >= 1');
  return slice(a, i);
}

export function column(a: NDArray, j: number): NDArray {
  if (a.ndim !== 2) throw new ShapeError('column() requires 2-D array');
  return slice(a, [null, null], j);
}

/** Boolean mask select — always a 1-D copy. */
export function select(a: NDArray, mask: NDArray): NDArray {
  if (mask.dtype !== 'bool') throw new ShapeError('select mask must be bool');
  if (mask.size !== a.size) throw new ShapeError('mask size must match array size');
  const vals: Scalar[] = [];
  const aVals = [...a.values()];
  const mVals = [...mask.values()];
  for (let i = 0; i < aVals.length; i++) if (mVals[i]) vals.push(aVals[i]);
  const data = createTypedArray(a.dtype, vals.length);
  for (let i = 0; i < vals.length; i++) {
    (data as { [k: number]: number | bigint })[i] = vals[i] as never;
  }
  return new NDArray({ data, shape: [vals.length], dtype: a.dtype, ownsData: true });
}

export function attachIndexingMethods(): void {
  const proto = NDArray.prototype as unknown as Record<string, unknown>;
  proto.slice = function (this: NDArray, ...specs: SliceSpec[]): NDArray {
    return slice(this, ...specs);
  };
  proto.row = function (this: NDArray, i: number): NDArray {
    return row(this, i);
  };
  proto.column = function (this: NDArray, j: number): NDArray {
    return column(this, j);
  };
  proto.select = function (this: NDArray, mask: NDArray): NDArray {
    return select(this, mask);
  };
}
