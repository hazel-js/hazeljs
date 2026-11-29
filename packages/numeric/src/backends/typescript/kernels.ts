import { broadcastShapes, broadcastStrides } from '../../core/broadcasting';
import {
  coerceScalar,
  createTypedArray,
  isBigIntDtype,
  promoteDtypes,
  type DType,
  type Scalar,
} from '../../core/dtype';
import { NDArray } from '../../core/ndarray';
import { shapeSize } from '../../core/shape';
import { flatIndex, rowMajorStrides } from '../../core/strides';
import { DTypeError } from '../../errors';

export function asNDArray(x: NDArray | Scalar): NDArray {
  if (x instanceof NDArray) return x;
  const dtype = typeof x === 'bigint' ? 'int64' : typeof x === 'boolean' ? 'bool' : 'float64';
  const data = createTypedArray(dtype, 1);
  (data as { [k: number]: number | bigint })[0] = coerceScalar(x, dtype) as never;
  return new NDArray({ data, shape: [], dtype, ownsData: true });
}

function writeOut(dtype: DType, size: number, shape: readonly number[]): NDArray {
  return new NDArray({
    data: createTypedArray(dtype, Math.max(size, shape.length === 0 ? 1 : size)),
    shape,
    strides: rowMajorStrides(shape),
    dtype,
    ownsData: true,
  });
}

function unravel(flat: number, shape: readonly number[]): number[] {
  const coords = new Array(shape.length);
  let rem = flat;
  for (let i = shape.length - 1; i >= 0; i--) {
    const dim = Math.max(shape[i], 1);
    coords[i] = rem % dim;
    rem = Math.floor(rem / dim);
  }
  return coords;
}

/** Elementwise binary op with broadcasting. */
export function binaryOp(
  aIn: NDArray | Scalar,
  bIn: NDArray | Scalar,
  fn: (a: number, b: number) => number,
  fnBig?: (a: bigint, b: bigint) => bigint
): NDArray {
  const a = asNDArray(aIn);
  const b = asNDArray(bIn);
  const dtype = promoteDtypes(a.dtype, b.dtype);
  const shape = broadcastShapes(a.shape, b.shape);
  const size = shapeSize(shape);
  const out = writeOut(dtype, size, shape);
  const aStrides = broadcastStrides(a.shape, a.strides, shape);
  const bStrides = broadcastStrides(b.shape, b.strides, shape);

  if (isBigIntDtype(dtype)) {
    if (!fnBig) throw new DTypeError(`Operation not supported for ${dtype}`);
    const od = out.data as BigInt64Array;
    for (let i = 0; i < size; i++) {
      const coords = unravel(i, shape);
      const av = BigInt(
        coerceScalar(a.data[flatIndex(coords, aStrides, a.offset)] as Scalar, dtype)
      );
      const bv = BigInt(
        coerceScalar(b.data[flatIndex(coords, bStrides, b.offset)] as Scalar, dtype)
      );
      od[i] = fnBig(av, bv);
    }
    return out;
  }

  const od = out.data as Float64Array;
  const n = size === 0 && shape.length === 0 ? 1 : size;
  for (let i = 0; i < n; i++) {
    const coords = shape.length ? unravel(i, shape) : [];
    const aValue = a.data[flatIndex(coords, aStrides, a.offset)];
    const bValue = b.data[flatIndex(coords, bStrides, b.offset)];
    const av = typeof aValue === 'bigint' ? Number(coerceScalar(aValue, dtype)) : aValue;
    const bv = typeof bValue === 'bigint' ? Number(coerceScalar(bValue, dtype)) : bValue;
    od[i] = fn(av, bv);
  }
  return out;
}

export function unaryOp(
  aIn: NDArray | Scalar,
  fn: (a: number) => number,
  outDtype?: DType
): NDArray {
  const a = asNDArray(aIn);
  const dtype =
    outDtype ??
    (a.dtype === 'bool' || isBigIntDtype(a.dtype)
      ? 'float64'
      : a.dtype === 'int64'
        ? 'float64'
        : a.dtype);
  const out = writeOut(dtype === 'bool' ? 'bool' : dtype, a.size || 1, a.shape);
  let j = 0;
  for (const v of a.values()) {
    const r = fn(
      typeof v === 'bigint' && dtype !== 'bool' ? Number(coerceScalar(v, dtype)) : Number(v)
    );
    if (dtype === 'bool') (out.data as Uint8Array)[j++] = r ? 1 : 0;
    else (out.data as Float64Array)[j++] = r;
  }
  if (a.shape.length === 0 && a.size === 0) {
    // scalar path already size 1 via asNDArray
  }
  return out;
}

export function compareOp(
  aIn: NDArray | Scalar,
  bIn: NDArray | Scalar,
  fn: (a: number | bigint, b: number | bigint) => boolean
): NDArray {
  const a = asNDArray(aIn);
  const b = asNDArray(bIn);
  const shape = broadcastShapes(a.shape, b.shape);
  const size = shapeSize(shape);
  const out = writeOut('bool', size || 1, shape);
  const aStrides = broadcastStrides(a.shape, a.strides, shape);
  const bStrides = broadcastStrides(b.shape, b.strides, shape);
  const n = size === 0 && shape.length === 0 ? 1 : size;
  for (let i = 0; i < n; i++) {
    const coords = shape.length ? unravel(i, shape) : [];
    const av = a.data[flatIndex(coords, aStrides, a.offset)];
    const bv = b.data[flatIndex(coords, bStrides, b.offset)];
    (out.data as Uint8Array)[i] = fn(av, bv) ? 1 : 0;
  }
  return out;
}
