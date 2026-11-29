import {
  coerceScalar,
  createTypedArray,
  defaultDtypeFromValue,
  dtypeFromTypedArray,
  isBigIntDtype,
  type DType,
  type NumericTypedArray,
  type Scalar,
} from '../core/dtype';
import { NDArray } from '../core/ndarray';
import { normalizeShape, shapeSize } from '../core/shape';
import { rowMajorStrides } from '../core/strides';
import { DTypeError, ShapeError } from '../errors';

export type ArrayLike = Scalar | NDArray | readonly ArrayLike[];

function inferNested(data: unknown): { shape: number[]; flat: Scalar[]; dtype: DType } {
  if (typeof data === 'number' || typeof data === 'boolean' || typeof data === 'bigint') {
    return { shape: [], flat: [data], dtype: defaultDtypeFromValue(data) };
  }
  if (!Array.isArray(data)) throw new DTypeError('array() expects nested arrays or scalar');

  const shape: number[] = [];
  let cursor: unknown = data;
  while (Array.isArray(cursor)) {
    shape.push(cursor.length);
    if (cursor.length === 0) break;
    const first = cursor[0];
    for (const el of cursor) {
      if (Array.isArray(el) !== Array.isArray(first)) {
        throw new ShapeError('Inhomogeneous nested array');
      }
      if (Array.isArray(el) && Array.isArray(first) && el.length !== first.length) {
        throw new ShapeError('Inhomogeneous nested array lengths');
      }
    }
    cursor = first;
  }

  const flat: Scalar[] = [];
  const walk = (node: unknown, depth: number): void => {
    if (depth === shape.length) {
      if (typeof node !== 'number' && typeof node !== 'boolean' && typeof node !== 'bigint') {
        throw new DTypeError(`Invalid scalar at leaf: ${String(node)}`);
      }
      flat.push(node);
      return;
    }
    if (!Array.isArray(node) || node.length !== shape[depth]) {
      throw new ShapeError('Ragged nested array');
    }
    for (const child of node) walk(child, depth + 1);
  };
  walk(data, 0);

  let dtype: DType = 'float64';
  if (flat.length && flat.every((v) => typeof v === 'boolean')) {
    dtype = 'bool';
  } else if (
    flat.some((value) => typeof value === 'bigint') &&
    !flat.some((value) => typeof value === 'number' && !Number.isInteger(value))
  ) {
    dtype = 'int64';
  }

  return { shape, flat, dtype };
}

export function array(data: unknown, opts?: { dtype?: DType; copy?: boolean }): NDArray {
  if (data instanceof NDArray) {
    const a = opts?.dtype && opts.dtype !== data.dtype ? data.astype(opts.dtype) : data;
    return opts?.copy === false ? a : a.copy();
  }
  const inferred = inferNested(data);
  const dtype = opts?.dtype ?? inferred.dtype;
  const buf = createTypedArray(dtype, inferred.flat.length);
  for (let i = 0; i < inferred.flat.length; i++) {
    (buf as { [k: number]: number | bigint })[i] = coerceScalar(inferred.flat[i], dtype) as never;
  }
  return new NDArray({ data: buf, shape: inferred.shape, dtype, ownsData: true });
}

export function asarray(data: unknown, opts?: { dtype?: DType }): NDArray {
  if (data instanceof NDArray) {
    return opts?.dtype && opts.dtype !== data.dtype ? data.astype(opts.dtype) : data;
  }
  return array(data, opts);
}

export function zeros(shape: number | readonly number[], opts?: { dtype?: DType }): NDArray {
  const s = normalizeShape(shape);
  const dtype = opts?.dtype ?? 'float64';
  const data = createTypedArray(dtype, shapeSize(s));
  return new NDArray({ data, shape: s, dtype, ownsData: true });
}

export function ones(shape: number | readonly number[], opts?: { dtype?: DType }): NDArray {
  return full(shape, 1, opts);
}

export function full(
  shape: number | readonly number[],
  fillValue: Scalar,
  opts?: { dtype?: DType }
): NDArray {
  const s = normalizeShape(shape);
  const dtype = opts?.dtype ?? defaultDtypeFromValue(fillValue);
  const n = shapeSize(s);
  const data = createTypedArray(dtype, n);
  const v = coerceScalar(fillValue, dtype);
  for (let i = 0; i < n; i++) (data as { [k: number]: number | bigint })[i] = v as never;
  return new NDArray({ data, shape: s, dtype, ownsData: true });
}

/** Zero-filled; never exposes uninitialized memory. */
export function empty(shape: number | readonly number[], opts?: { dtype?: DType }): NDArray {
  return zeros(shape, opts);
}

export function zerosLike(a: NDArray, opts?: { dtype?: DType }): NDArray {
  return zeros(a.shape, { dtype: opts?.dtype ?? a.dtype });
}

export function onesLike(a: NDArray, opts?: { dtype?: DType }): NDArray {
  return ones(a.shape, { dtype: opts?.dtype ?? a.dtype });
}

export function fullLike(a: NDArray, fillValue: Scalar, opts?: { dtype?: DType }): NDArray {
  return full(a.shape, fillValue, { dtype: opts?.dtype ?? a.dtype });
}

export function arange(start: number, stop?: number, step = 1, opts?: { dtype?: DType }): NDArray {
  let a = 0;
  let b = start;
  if (stop !== undefined) {
    a = start;
    b = stop;
  }
  if (step === 0) throw new ShapeError('arange step cannot be 0');
  const n = Math.max(0, Math.ceil((b - a) / step));
  const dtype = opts?.dtype ?? 'float64';
  const data = createTypedArray(dtype, n);
  for (let i = 0; i < n; i++) {
    const v = a + i * step;
    (data as { [k: number]: number | bigint })[i] = coerceScalar(v, dtype) as never;
  }
  return new NDArray({ data, shape: [n], dtype, ownsData: true });
}

export function linspace(
  start: number,
  stop: number,
  num = 50,
  opts?: { dtype?: DType; endpoint?: boolean }
): NDArray {
  const endpoint = opts?.endpoint !== false;
  const dtype = opts?.dtype ?? 'float64';
  if (num < 0 || !Number.isInteger(num))
    throw new ShapeError('linspace num must be non-negative integer');
  const data = createTypedArray(dtype, num);
  if (num === 0) return new NDArray({ data, shape: [0], dtype, ownsData: true });
  if (num === 1) {
    (data as Float64Array)[0] = start;
    return new NDArray({ data, shape: [1], dtype, ownsData: true });
  }
  const div = endpoint ? num - 1 : num;
  for (let i = 0; i < num; i++) {
    (data as Float64Array)[i] = start + ((stop - start) * i) / div;
  }
  return new NDArray({ data, shape: [num], dtype, ownsData: true });
}

export function logspace(
  start: number,
  stop: number,
  num = 50,
  opts?: { dtype?: DType; base?: number }
): NDArray {
  const base = opts?.base ?? 10;
  const lin = linspace(start, stop, num, { dtype: 'float64' });
  const data = createTypedArray(opts?.dtype ?? 'float64', num);
  for (let i = 0; i < num; i++) {
    (data as Float64Array)[i] = base ** (lin.data as Float64Array)[i];
  }
  return new NDArray({ data, shape: [num], dtype: opts?.dtype ?? 'float64', ownsData: true });
}

export function eye(n: number, opts?: { dtype?: DType; m?: number; k?: number }): NDArray {
  const m = opts?.m ?? n;
  const k = opts?.k ?? 0;
  const dtype = opts?.dtype ?? 'float64';
  const out = zeros([n, m], { dtype });
  for (let i = 0; i < n; i++) {
    const j = i + k;
    if (j >= 0 && j < m) out.set([i, j], 1);
  }
  return out;
}

export function identity(n: number, opts?: { dtype?: DType }): NDArray {
  return eye(n, opts);
}

export function diag(v: NDArray | readonly number[], opts?: { k?: number }): NDArray {
  const k = opts?.k ?? 0;
  const vec = Array.isArray(v) ? array(v as number[]) : (v as NDArray).ravel();
  const n = vec.size + Math.abs(k);
  const out = zeros([n, n], { dtype: vec.dtype });
  for (let i = 0; i < vec.size; i++) {
    const r = k >= 0 ? i : i - k;
    const c = k >= 0 ? i + k : i;
    if (r >= 0 && r < n && c >= 0 && c < n) out.set([r, c], vec.get(i) as Scalar);
  }
  return out;
}

export function fromTypedArray(
  data: NumericTypedArray,
  opts?: { shape?: number | readonly number[]; dtype?: DType; copy?: boolean }
): NDArray {
  const dtype = opts?.dtype ?? dtypeFromTypedArray(data);
  if (opts?.dtype && opts.dtype !== dtypeFromTypedArray(data) && !opts.copy) {
    throw new DTypeError('fromTypedArray dtype mismatch requires copy: true');
  }
  const shape = opts?.shape !== undefined ? normalizeShape(opts.shape) : [data.length];
  if (shapeSize(shape) !== data.length) {
    throw new ShapeError(`shape [${shape}] size does not match buffer length ${data.length}`);
  }
  const buf =
    opts?.copy === false && dtype === dtypeFromTypedArray(data)
      ? data
      : ((): NumericTypedArray => {
          const c = createTypedArray(dtype, data.length);
          if (
            isBigIntDtype(dtype) ===
            (data instanceof BigInt64Array || data instanceof BigUint64Array)
          ) {
            c.set(data as never);
          } else {
            for (let i = 0; i < data.length; i++) {
              (c as { [k: number]: number | bigint })[i] = coerceScalar(
                data[i] as Scalar,
                dtype
              ) as never;
            }
          }
          return c;
        })();
  return new NDArray({
    data: buf,
    shape,
    strides: rowMajorStrides(shape),
    dtype,
    ownsData: opts?.copy !== false,
  });
}

export function fromBuffer(
  buffer: ArrayBufferLike,
  opts: { dtype: DType; shape: number | readonly number[]; byteOffset?: number; copy?: boolean }
): NDArray {
  const shape = normalizeShape(opts.shape);
  const n = shapeSize(shape);
  const view = createTypedArray(opts.dtype, 0);
  const Ctor = view.constructor as new (
    buf: ArrayBufferLike,
    offset?: number,
    length?: number
  ) => NumericTypedArray;
  const byteOffset = opts.byteOffset ?? 0;
  const data = new Ctor(buffer, byteOffset, n);
  if (opts.copy) {
    const c = createTypedArray(opts.dtype, n);
    c.set(data as never);
    return new NDArray({ data: c, shape, dtype: opts.dtype, ownsData: true });
  }
  return new NDArray({ data, shape, dtype: opts.dtype, ownsData: false });
}

export function fromIterable(iter: Iterable<Scalar>, opts?: { dtype?: DType }): NDArray {
  return array([...iter], opts);
}
