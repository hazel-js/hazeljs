import { asNDArray } from '../backends/typescript/kernels';
import { coerceScalar, createTypedArray, promoteDtypes, type Scalar } from '../core/dtype';
import { NDArray } from '../core/ndarray';
import { normalizeAxis, shapeSize } from '../core/shape';
import { ShapeError } from '../errors';
import { zeros } from '../creation';
import { slice } from '../indexing';
import { broadcastShapes, broadcastStrides } from '../core/broadcasting';

export function reshape(a: NDArray, shape: number | readonly number[]): NDArray {
  return a.reshape(typeof shape === 'number' ? [shape] : shape);
}

export function ravel(a: NDArray): NDArray {
  return a.ravel();
}

export function transpose(a: NDArray, axes?: readonly number[]): NDArray {
  return a.transpose(...(axes ?? []));
}

export function squeeze(a: NDArray, axis?: number | readonly number[]): NDArray {
  return a.squeeze(axis);
}

/** Select between two broadcastable arrays or scalars element by element. */
export function where(condition: NDArray, x: NDArray | Scalar, y: NDArray | Scalar): NDArray {
  const left = asNDArray(x);
  const right = asNDArray(y);
  const shape = broadcastShapes(condition.shape, left.shape, right.shape);
  const dtype = promoteDtypes(left.dtype, right.dtype);
  const data = createTypedArray(dtype, shapeSize(shape));
  const xValues = broadcastTo(left, shape).values();
  const yValues = broadcastTo(right, shape).values();
  let i = 0;
  for (const value of broadcastTo(condition, shape).values()) {
    const nextLeft = xValues.next().value as Scalar;
    const nextRight = yValues.next().value as Scalar;
    const chooseLeft = value !== false && value !== 0 && value !== 0n;
    data[i++] = coerceScalar(chooseLeft ? nextLeft : nextRight, dtype);
  }
  return new NDArray({ data, shape, dtype });
}

export function concatenate(arrays: NDArray[], opts?: { axis?: number }): NDArray {
  if (!arrays.length) throw new ShapeError('concatenate requires at least one array');
  const axis = normalizeAxis(opts?.axis ?? 0, arrays[0].ndim);
  const ndim = arrays[0].ndim;
  for (const a of arrays) {
    if (a.ndim !== ndim) throw new ShapeError('All arrays must have same ndim');
    for (let i = 0; i < ndim; i++) {
      if (i !== axis && a.shape[i] !== arrays[0].shape[i]) {
        throw new ShapeError('Shape mismatch in concatenate');
      }
    }
  }
  const outShape = [...arrays[0].shape];
  outShape[axis] = arrays.reduce((s, a) => s + a.shape[axis], 0);
  const out = zeros(outShape, { dtype: arrays[0].dtype });
  let offset = 0;
  for (const a of arrays) {
    const idx = new Array(ndim).fill(0);
    const copyInto = (dim: number): void => {
      if (dim === ndim) {
        const dest = [...idx];
        dest[axis] = idx[axis] + offset;
        out.set(dest, a.get(...idx) as Scalar);
        return;
      }
      for (let i = 0; i < a.shape[dim]; i++) {
        idx[dim] = i;
        copyInto(dim + 1);
      }
    };
    copyInto(0);
    offset += a.shape[axis];
  }
  return out;
}

export function stack(arrays: NDArray[], opts?: { axis?: number }): NDArray {
  if (!arrays.length) throw new ShapeError('stack requires arrays');
  const expanded = arrays.map((a) => expandDims(a, opts?.axis ?? 0));
  return concatenate(expanded, { axis: opts?.axis ?? 0 });
}

export function hstack(arrays: NDArray[]): NDArray {
  if (arrays[0].ndim === 1) return concatenate(arrays, { axis: 0 });
  return concatenate(arrays, { axis: 1 });
}

export function vstack(arrays: NDArray[]): NDArray {
  const rows = arrays.map((a) => (a.ndim === 1 ? a.reshape(1, a.size) : a));
  return concatenate(rows, { axis: 0 });
}

export function expandDims(a: NDArray, axis: number): NDArray {
  const ax = axis < 0 ? axis + a.ndim + 1 : axis;
  if (ax < 0 || ax > a.ndim) throw new ShapeError(`expandDims axis ${axis} invalid`);
  const shape = [...a.shape];
  shape.splice(ax, 0, 1);
  const strides = [...a.strides];
  strides.splice(ax, 0, strides[ax] ?? 1);
  return new NDArray({
    data: a.data,
    shape,
    strides,
    dtype: a.dtype,
    offset: a.offset,
    ownsData: false,
  });
}

export function swapAxes(a: NDArray, axis1: number, axis2: number): NDArray {
  const a1 = normalizeAxis(axis1, a.ndim);
  const a2 = normalizeAxis(axis2, a.ndim);
  const axes = Array.from({ length: a.ndim }, (_, i) => i);
  axes[a1] = a2;
  axes[a2] = a1;
  return a.transpose(...axes);
}

export function moveAxis(a: NDArray, source: number, destination: number): NDArray {
  const src = normalizeAxis(source, a.ndim);
  const dst = normalizeAxis(destination, a.ndim);
  const axes = Array.from({ length: a.ndim }, (_, i) => i);
  const [moved] = axes.splice(src, 1);
  axes.splice(dst, 0, moved);
  return a.transpose(...axes);
}

export function split(
  a: NDArray,
  indicesOrSections: number | number[],
  opts?: { axis?: number }
): NDArray[] {
  const axis = normalizeAxis(opts?.axis ?? 0, a.ndim);
  const n = a.shape[axis];
  let cuts: number[];
  if (typeof indicesOrSections === 'number') {
    if (n % indicesOrSections !== 0)
      throw new ShapeError('Array split does not result in equal size');
    const step = n / indicesOrSections;
    cuts = Array.from({ length: indicesOrSections - 1 }, (_, i) => (i + 1) * step);
  } else {
    cuts = [...indicesOrSections];
  }
  const bounds = [0, ...cuts, n];
  const out: NDArray[] = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const start = bounds[i];
    const stop = bounds[i + 1];
    const specs = a.shape.map((_, ax) =>
      ax === axis ? ([start, stop] as [number, number]) : ([null, null] as [null, null])
    );
    out.push(slice(a, ...specs));
  }
  return out;
}

export function repeat(a: NDArray, repeats: number, opts?: { axis?: number }): NDArray {
  if (opts?.axis === undefined) {
    const flat = [...a.values()];
    const data = createTypedArray(a.dtype, flat.length * repeats);
    let k = 0;
    for (const v of flat)
      for (let r = 0; r < repeats; r++)
        (data as { [i: number]: number | bigint })[k++] = v as never;
    return new NDArray({ data, shape: [flat.length * repeats], dtype: a.dtype });
  }
  const axis = normalizeAxis(opts.axis, a.ndim);
  const parts: NDArray[] = [];
  for (let i = 0; i < a.shape[axis]; i++) {
    const specs = a.shape.map((_, ax) => (ax === axis ? i : ([null, null] as [null, null])));
    const sl = slice(a, ...specs);
    for (let r = 0; r < repeats; r++) parts.push(expandDims(sl, axis));
  }
  return concatenate(parts, { axis });
}

export function tile(a: NDArray, reps: number | number[]): NDArray {
  const r = typeof reps === 'number' ? [reps] : [...reps];
  let out = a;
  while (r.length < out.ndim) r.unshift(1);
  while (out.ndim < r.length) out = expandDims(out, 0);
  for (let ax = 0; ax < r.length; ax++) {
    if (r[ax] === 1) continue;
    const copies = Array.from({ length: r[ax] }, () => out);
    out = concatenate(copies, { axis: ax });
  }
  return out;
}

export function roll(a: NDArray, shift: number): NDArray {
  const flat = a.ravel().copy();
  const n = flat.size;
  const s = ((shift % n) + n) % n;
  const data = createTypedArray(a.dtype, n);
  for (let i = 0; i < n; i++) {
    (data as { [k: number]: number | bigint })[i] = flat.get((i - s + n) % n) as never;
  }
  return new NDArray({ data, shape: a.shape, dtype: a.dtype });
}

export function flip(a: NDArray, opts?: { axis?: number }): NDArray {
  const axis = opts?.axis !== undefined ? normalizeAxis(opts.axis, a.ndim) : 0;
  const out = a.copy();
  const n = a.shape[axis];
  const idx = new Array(a.ndim).fill(0);
  const swapPairs = (dim: number): void => {
    if (dim === axis) {
      for (let i = 0; i < Math.floor(n / 2); i++) {
        idx[axis] = i;
        const j = n - 1 - i;
        const left = [...idx];
        const right = [...idx];
        right[axis] = j;
        const tmp = out.get(...left);
        out.set(left, out.get(...right) as Scalar);
        out.set(right, tmp as Scalar);
      }
      return;
    }
    if (dim === a.ndim) return;
    for (let i = 0; i < a.shape[dim]; i++) {
      idx[dim] = i;
      swapPairs(dim + 1);
    }
  };
  // Simpler for 1-D / along last axis heavy cases: reverse flat when axis covers full
  if (a.ndim === 1) {
    const vals = [...a.values()].reverse();
    const data = createTypedArray(a.dtype, vals.length);
    for (let i = 0; i < vals.length; i++)
      (data as { [k: number]: number | bigint })[i] = vals[i] as never;
    return new NDArray({ data, shape: a.shape, dtype: a.dtype });
  }
  swapPairs(0);
  return out;
}

export function pad(
  a: NDArray,
  padWidth: number | number[][],
  opts?: { constantValue?: Scalar }
): NDArray {
  const val = opts?.constantValue ?? 0;
  const pads: number[][] =
    typeof padWidth === 'number' ? a.shape.map(() => [padWidth, padWidth]) : padWidth;
  if (pads.length !== a.ndim) throw new ShapeError('padWidth rank mismatch');
  const outShape = a.shape.map((d, i) => d + pads[i][0] + pads[i][1]);
  const out = zeros(outShape, { dtype: a.dtype });
  if (val !== 0) {
    for (let i = 0; i < out.size; i++)
      (out.data as { [k: number]: number | bigint })[i] = val as never;
  }
  const idx = new Array(a.ndim).fill(0);
  const walk = (dim: number): void => {
    if (dim === a.ndim) {
      const dest = idx.map((v, i) => v + pads[i][0]);
      out.set(dest, a.get(...idx) as Scalar);
      return;
    }
    for (let i = 0; i < a.shape[dim]; i++) {
      idx[dim] = i;
      walk(dim + 1);
    }
  };
  walk(0);
  return out;
}

export function broadcastTo(a: NDArray, shape: readonly number[]): NDArray {
  const out = broadcastShapes(a.shape, shape);
  for (let i = 0; i < shape.length; i++) {
    if (out[i] !== shape[i]) throw new ShapeError(`Cannot broadcast [${a.shape}] to [${shape}]`);
  }
  const strides = broadcastStrides(a.shape, a.strides, shape);
  return new NDArray({
    data: a.data,
    shape: [...shape],
    strides,
    dtype: a.dtype,
    offset: a.offset,
    ownsData: false,
  });
}
