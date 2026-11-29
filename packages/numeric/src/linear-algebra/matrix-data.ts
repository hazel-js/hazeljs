import { NDArray } from '../core/ndarray';
import type { Scalar } from '../core/dtype';
import { DTypeError, NumericError, ShapeError } from '../errors';

export function float64Value(value: Scalar): number {
  const result = Number(value);
  if (typeof value === 'bigint' && BigInt(result) !== value) {
    throw new DTypeError('BigInt value cannot be represented exactly as float64');
  }
  return result;
}

export function finiteWorkspace(input: NDArray): Float64Array {
  const data = asContiguousF64(input).slice();
  if (!data.every(Number.isFinite)) throw new NumericError('Linear algebra requires finite inputs');
  return data;
}

export function requireMatrix(input: NDArray, operation: string): void {
  if (input.ndim !== 2) throw new ShapeError(operation + ' requires a two-dimensional input');
}

export function resultArray(data: Float64Array, shape: readonly number[]): NDArray {
  if (!data.every(Number.isFinite))
    throw new NumericError('Linear algebra result exceeds float64 range');
  return new NDArray({ data, shape, dtype: 'float64' });
}

export function asContiguousF64(a: NDArray): Float64Array {
  if (a.dtype === 'float64' && a.isContiguous) {
    const buf = a.toTypedArray() as Float64Array;
    if (a.offset === 0 && buf.length === a.size) return buf;
    return buf.subarray(a.offset, a.offset + a.size) as Float64Array;
  }
  const out = new Float64Array(a.size);
  let i = 0;
  for (const v of a.values()) out[i++] = float64Value(v);
  return out;
}
