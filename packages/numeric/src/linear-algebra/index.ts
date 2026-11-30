import '../ndarray-methods';
import { createTypedArray } from '../core/dtype';
import { NDArray } from '../core/ndarray';
import { ShapeError } from '../errors';
import { asNDArray } from '../backends/typescript/kernels';
import type { ArrayOrScalar } from '../arithmetic';
import { dotF64 } from '../backends/typescript/matmul';
import { asContiguousF64, float64Value } from './matrix-data';
import { execute } from '../execution';
import type { ExecutionOptions } from '../execution';
import { lu, qr } from './decompositions';
import { svd } from './svd';

export function dot(aIn: ArrayOrScalar, bIn: ArrayOrScalar): NDArray {
  const a = asNDArray(aIn).ravel();
  const b = asNDArray(bIn).ravel();
  if (a.size !== b.size) throw new ShapeError(`dot size mismatch ${a.size} vs ${b.size}`);
  const av = asContiguousF64(a);
  const bv = asContiguousF64(b);
  const data = createTypedArray('float64', 1);
  data[0] = dotF64(av, bv, 0, 0, a.size);
  return new NDArray({ data, shape: [], dtype: 'float64' });
}

export function inner(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return dot(a, b);
}

export function outer(aIn: ArrayOrScalar, bIn: ArrayOrScalar): NDArray {
  const a = asNDArray(aIn).ravel();
  const b = asNDArray(bIn).ravel();
  const av = asContiguousF64(a);
  const bv = asContiguousF64(b);
  const data = createTypedArray('float64', a.size * b.size) as Float64Array;
  let k = 0;
  for (let i = 0; i < av.length; i++) {
    const ai = av[i];
    for (let j = 0; j < bv.length; j++) data[k++] = ai * bv[j];
  }
  return new NDArray({ data, shape: [a.size, b.size], dtype: 'float64' });
}

export function trace(a: NDArray): NDArray {
  if (a.ndim !== 2) throw new ShapeError('trace requires 2-D');
  const n = Math.min(a.shape[0], a.shape[1]);
  let s = 0;
  for (let i = 0; i < n; i++) s += float64Value(a.get(i, i));
  const data = createTypedArray('float64', 1);
  data[0] = s;
  return new NDArray({ data, shape: [], dtype: 'float64' });
}

export function norm(a: NDArray, opts?: { ord?: number | 'fro' }): NDArray {
  const ord = opts?.ord ?? 2;
  const vals = asContiguousF64(a.ravel());
  const data = createTypedArray('float64', 1);
  if (ord === 'fro' || ord === 2) {
    data[0] = Math.sqrt(dotF64(vals, vals));
  } else if (ord === 1) {
    let s = 0;
    for (let i = 0; i < vals.length; i++) s += Math.abs(vals[i]);
    data[0] = s;
  } else if (ord === Infinity) {
    let m = 0;
    for (let i = 0; i < vals.length; i++) m = Math.max(m, Math.abs(vals[i]));
    data[0] = m;
  } else {
    const p = ord as number;
    let s = 0;
    for (let i = 0; i < vals.length; i++) s += Math.abs(vals[i]) ** p;
    data[0] = s ** (1 / p);
  }
  return new NDArray({ data, shape: [], dtype: 'float64' });
}

export { lu, qr, svd };
export type { LUResult, QRResult } from './decompositions';
export type { SVDResult } from './svd';

/** Multiply two one- or two-dimensional arrays. */
export function matmul(a: NDArray, b: NDArray, options?: ExecutionOptions): NDArray {
  return execute('matmul', [a, b], options);
}

/** Solve AX = B for a vector or a matrix of right-hand sides. */
export function solve(a: NDArray, b: NDArray, options?: ExecutionOptions): NDArray {
  return execute('solve', [a, b], options);
}

/** Compute the lower triangular Cholesky factor of a symmetric positive-definite matrix. */
export function cholesky(a: NDArray, options?: ExecutionOptions): NDArray {
  return execute('cholesky', [a], options);
}

export const linalg = { dot, matmul, outer, inner, trace, norm, solve, lu, qr, cholesky, svd };
