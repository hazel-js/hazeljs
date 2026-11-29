import { createTypedArray } from '../core/dtype';
import { NDArray } from '../core/ndarray';
import { ShapeError } from '../errors';
import { matmulF32, matmulF64 } from '../backends/typescript/matmul';
import { asContiguousF64 } from './matrix-data';

function asContiguousF32(a: NDArray): Float32Array {
  if (a.dtype === 'float32' && a.isContiguous) {
    const buf = a.toTypedArray() as Float32Array;
    if (a.offset === 0 && buf.length === a.size) return buf;
    return buf.subarray(a.offset, a.offset + a.size) as Float32Array;
  }
  const out = new Float32Array(a.size);
  let i = 0;
  for (const v of a.values()) out[i++] = Number(v);
  return out;
}

/** Matrix multiplication for 1-D/2-D (NumPy-like). */
export function matmulTypeScript(aIn: NDArray, bIn: NDArray): NDArray {
  let a = aIn;
  let b = bIn;
  if (a.ndim === 1) a = a.reshape(1, a.size);
  if (b.ndim === 1) b = b.reshape(b.size, 1);
  if (a.ndim !== 2 || b.ndim !== 2) throw new ShapeError('matmul supports 1-D/2-D only');
  const [m, k] = a.shape;
  const [k2, n] = b.shape;
  if (k !== k2) throw new ShapeError(`matmul shape mismatch (${m},${k}) x (${k2},${n})`);

  let data: Float64Array | Float32Array;
  let dtype: 'float64' | 'float32' = 'float64';

  if (a.dtype === 'float32' && b.dtype === 'float32') {
    dtype = 'float32';
    data = matmulF32(asContiguousF32(a), asContiguousF32(b), m, k, n);
  } else {
    data = matmulF64(asContiguousF64(a), asContiguousF64(b), m, k, n);
  }

  let out = new NDArray({ data, shape: [m, n], dtype, ownsData: true });
  if (aIn.ndim === 1 && bIn.ndim !== 1) out = out.reshape(n);
  else if (bIn.ndim === 1 && aIn.ndim !== 1) out = out.reshape(m);
  else if (aIn.ndim === 1 && bIn.ndim === 1) {
    const scalar = createTypedArray('float64', 1);
    scalar[0] = data[0];
    return new NDArray({ data: scalar, shape: [], dtype: 'float64' });
  }
  return out;
}
