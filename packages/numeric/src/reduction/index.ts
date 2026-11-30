import { coerceScalar, createTypedArray } from '../core/dtype';
import { NDArray } from '../core/ndarray';
import { normalizeAxes, normalizeAxis } from '../core/shape';

export type ReduceOpts = {
  axis?: number | readonly number[];
  keepDims?: boolean;
  ddof?: number;
};

function materialize(a: NDArray): { values: number[]; shape: readonly number[] } {
  const values: number[] = [];
  for (const v of a.values()) values.push(Number(coerceScalar(v, 'float64')));
  return { values, shape: a.shape };
}

function axisReduce(
  a: NDArray,
  axes: number[],
  keepDims: boolean,
  reducer: (vals: number[]) => number,
  outDtype: 'float64' | 'int32' | 'bool' = 'float64'
): NDArray {
  const shape = a.shape;
  const reduced = new Set(axes);
  const outShape: number[] = [];
  for (let i = 0; i < shape.length; i++) {
    if (reduced.has(i)) {
      if (keepDims) outShape.push(1);
    } else outShape.push(shape[i]);
  }

  const outSize = outShape.reduce((p, d) => p * d, 1) || 1;
  const out = new NDArray({
    data: createTypedArray(outDtype, outShape.length === 0 ? 1 : outSize),
    shape: outShape.length === 0 && !keepDims ? [] : outShape,
    dtype: outDtype,
    ownsData: true,
  });

  const outCoords = new Array(out.shape.length).fill(0);
  const nOut = out.size === 0 ? 0 : Math.max(out.size, out.shape.length === 0 ? 1 : out.size);

  for (let oi = 0; oi < nOut; oi++) {
    // map out index to full coords
    const full = new Array(shape.length).fill(0);
    let odim = 0;
    for (let ax = 0; ax < shape.length; ax++) {
      if (reduced.has(ax)) {
        if (keepDims) {
          full[ax] = 0;
          odim++;
        }
      } else {
        full[ax] = outCoords[odim] ?? 0;
        odim++;
      }
    }

    const bucket: number[] = [];
    const iter = new Array(shape.length).fill(0);
    const gather = (dim: number): void => {
      if (dim === shape.length) {
        const value = a.get(...iter);
        bucket.push(
          outDtype === 'bool' ? Number(Boolean(value)) : Number(coerceScalar(value, 'float64'))
        );
        return;
      }
      if (reduced.has(dim)) {
        for (let i = 0; i < shape[dim]; i++) {
          iter[dim] = i;
          gather(dim + 1);
        }
      } else {
        iter[dim] = full[dim];
        gather(dim + 1);
      }
    };
    // Fix full coords for non-reduced axes from oi
    {
      let rem = oi;
      const freeAxes = shape.map((_, i) => i).filter((i) => !reduced.has(i));
      for (let f = freeAxes.length - 1; f >= 0; f--) {
        const ax = freeAxes[f];
        full[ax] = rem % shape[ax];
        rem = Math.floor(rem / shape[ax]);
      }
    }
    gather(0);

    const v = reducer(bucket);
    if (out.shape.length === 0) {
      (out.data as Float64Array)[0] = v;
    } else {
      (out.data as Float64Array)[oi] = v;
    }

    // advance outCoords
    for (let ax = outCoords.length - 1; ax >= 0; ax--) {
      outCoords[ax]++;
      if (outCoords[ax] < out.shape[ax]) break;
      outCoords[ax] = 0;
    }
  }

  return out;
}

export function sum(a: NDArray, opts?: ReduceOpts): NDArray {
  const { values, shape } = materialize(a);
  if (opts?.axis === undefined) {
    const s = values.reduce((p, v) => p + v, 0);
    const data = createTypedArray('float64', 1);
    data[0] = s;
    return new NDArray({ data, shape: opts?.keepDims ? shape.map(() => 1) : [], dtype: 'float64' });
  }
  return axisReduce(a, normalizeAxes(opts.axis, a.ndim), !!opts.keepDims, (vals) =>
    vals.reduce((p, v) => p + v, 0)
  );
}

export function product(a: NDArray, opts?: ReduceOpts): NDArray {
  if (opts?.axis === undefined) {
    const { values } = materialize(a);
    const data = createTypedArray('float64', 1);
    data[0] = values.reduce((p, v) => p * v, 1);
    return new NDArray({
      data,
      shape: opts?.keepDims ? a.shape.map(() => 1) : [],
      dtype: 'float64',
    });
  }
  return axisReduce(a, normalizeAxes(opts.axis, a.ndim), !!opts.keepDims, (vals) =>
    vals.reduce((p, v) => p * v, 1)
  );
}

export function mean(a: NDArray, opts?: ReduceOpts): NDArray {
  if (opts?.axis === undefined) {
    const { values } = materialize(a);
    const data = createTypedArray('float64', 1);
    data[0] = values.length ? values.reduce((p, v) => p + v, 0) / values.length : NaN;
    return new NDArray({ data, shape: [], dtype: 'float64' });
  }
  return axisReduce(a, normalizeAxes(opts.axis, a.ndim), !!opts.keepDims, (vals) =>
    vals.length ? vals.reduce((p, v) => p + v, 0) / vals.length : NaN
  );
}

export function min(a: NDArray, opts?: ReduceOpts): NDArray {
  if (opts?.axis === undefined) {
    const { values } = materialize(a);
    const data = createTypedArray('float64', 1);
    data[0] = values.length ? Math.min(...values) : Infinity;
    return new NDArray({ data, shape: [], dtype: 'float64' });
  }
  return axisReduce(a, normalizeAxes(opts.axis, a.ndim), !!opts.keepDims, (vals) =>
    Math.min(...vals)
  );
}

export function max(a: NDArray, opts?: ReduceOpts): NDArray {
  if (opts?.axis === undefined) {
    const { values } = materialize(a);
    const data = createTypedArray('float64', 1);
    data[0] = values.length ? Math.max(...values) : -Infinity;
    return new NDArray({ data, shape: [], dtype: 'float64' });
  }
  return axisReduce(a, normalizeAxes(opts.axis, a.ndim), !!opts.keepDims, (vals) =>
    Math.max(...vals)
  );
}

export function argmin(a: NDArray): NDArray {
  const { values } = materialize(a);
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i] < values[best]) best = i;
  const data = createTypedArray('int32', 1);
  (data as Int32Array)[0] = best;
  return new NDArray({ data, shape: [], dtype: 'int32' });
}

export function argmax(a: NDArray): NDArray {
  const { values } = materialize(a);
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i;
  const data = createTypedArray('int32', 1);
  (data as Int32Array)[0] = best;
  return new NDArray({ data, shape: [], dtype: 'int32' });
}

export function variance(a: NDArray, opts?: ReduceOpts): NDArray {
  const ddof = opts?.ddof ?? 0;
  if (opts?.axis === undefined) {
    const { values } = materialize(a);
    const m = values.reduce((p, v) => p + v, 0) / (values.length || 1);
    const data = createTypedArray('float64', 1);
    const denom = values.length - ddof;
    data[0] = denom > 0 ? values.reduce((p, v) => p + (v - m) ** 2, 0) / denom : NaN;
    return new NDArray({
      data,
      shape: opts?.keepDims ? a.shape.map(() => 1) : [],
      dtype: 'float64',
    });
  }
  return axisReduce(a, normalizeAxes(opts.axis, a.ndim), !!opts.keepDims, (vals) => {
    const m = vals.reduce((p, v) => p + v, 0) / (vals.length || 1);
    const denom = vals.length - ddof;
    return denom > 0 ? vals.reduce((p, v) => p + (v - m) ** 2, 0) / denom : NaN;
  });
}

export function std(a: NDArray, opts?: ReduceOpts): NDArray {
  const v = variance(a, opts);
  return new NDArray({
    data: ((): Float64Array => {
      const d = new Float64Array(v.size || 1);
      let i = 0;
      for (const x of v.values()) d[i++] = Math.sqrt(Number(x));
      return d;
    })(),
    shape: v.shape,
    dtype: 'float64',
  });
}

export function any(a: NDArray, opts?: ReduceOpts): NDArray {
  if (opts?.axis === undefined) {
    for (const v of a.values()) if (v) return arrayBool(true);
    return arrayBool(false);
  }
  return axisReduce(
    a,
    normalizeAxes(opts.axis, a.ndim),
    !!opts.keepDims,
    (vals) => (vals.some((v) => v) ? 1 : 0),
    'bool'
  );
}

export function all(a: NDArray, opts?: ReduceOpts): NDArray {
  if (opts?.axis === undefined) {
    for (const v of a.values()) if (!v) return arrayBool(false);
    return arrayBool(true);
  }
  return axisReduce(
    a,
    normalizeAxes(opts.axis, a.ndim),
    !!opts.keepDims,
    (vals) => (vals.every((v) => v) ? 1 : 0),
    'bool'
  );
}

function arrayBool(v: boolean): NDArray {
  const data = createTypedArray('bool', 1);
  (data as Uint8Array)[0] = v ? 1 : 0;
  return new NDArray({ data, shape: [], dtype: 'bool' });
}

export function countNonzero(a: NDArray): number {
  let n = 0;
  for (const v of a.values()) if (Number(v) !== 0) n++;
  return n;
}

export function cumulativeSum(a: NDArray, opts?: { axis?: number }): NDArray {
  if (opts?.axis === undefined && a.ndim === 0) return a.astype('float64');
  return scanAxis(a, normalizeAxis(opts?.axis ?? -1, a.ndim), 0, (x, y) => x + y);
}

export function cumulativeProduct(a: NDArray): NDArray {
  return cumprod(a).reshape(a.shape);
}

/** NumPy-style scans flatten the input when no axis is supplied. */
export function cumsum(a: NDArray, opts?: { axis?: number | null }): NDArray {
  return opts?.axis == null ? cumulativeSum(a.ravel()) : cumulativeSum(a, { axis: opts.axis });
}

export function cumprod(a: NDArray, opts?: { axis?: number | null }): NDArray {
  return opts?.axis == null
    ? scanAxis(a.ravel(), 0, 1, (x, y) => x * y)
    : scanAxis(a, normalizeAxis(opts.axis, a.ndim), 1, (x, y) => x * y);
}

function scanAxis(
  a: NDArray,
  axis: number,
  initial: number,
  combine: (accumulator: number, value: number) => number
): NDArray {
  const out = a.astype('float64');
  const data = out.data as Float64Array;
  const stride = out.strides[axis];
  const blockSize = out.shape[axis] * stride;
  for (let start = 0; start < data.length; start += blockSize) {
    for (let offset = 0; offset < stride; offset++) {
      let value = initial;
      for (let i = start + offset; i < start + blockSize; i += stride) {
        value = combine(value, data[i]);
        data[i] = value;
      }
    }
  }
  return out;
}

export function nanSum(a: NDArray): NDArray {
  const { values } = materialize(a);
  const data = createTypedArray('float64', 1);
  data[0] = values.filter((v) => !Number.isNaN(v)).reduce((p, v) => p + v, 0);
  return new NDArray({ data, shape: [], dtype: 'float64' });
}

export function nanMean(a: NDArray): NDArray {
  const { values } = materialize(a);
  const clean = values.filter((v) => !Number.isNaN(v));
  const data = createTypedArray('float64', 1);
  data[0] = clean.length ? clean.reduce((p, v) => p + v, 0) / clean.length : NaN;
  return new NDArray({ data, shape: [], dtype: 'float64' });
}

export function nanMin(a: NDArray): NDArray {
  const { values } = materialize(a);
  const clean = values.filter((v) => !Number.isNaN(v));
  const data = createTypedArray('float64', 1);
  data[0] = clean.length ? Math.min(...clean) : NaN;
  return new NDArray({ data, shape: [], dtype: 'float64' });
}

export function nanMax(a: NDArray): NDArray {
  const { values } = materialize(a);
  const clean = values.filter((v) => !Number.isNaN(v));
  const data = createTypedArray('float64', 1);
  data[0] = clean.length ? Math.max(...clean) : NaN;
  return new NDArray({ data, shape: [], dtype: 'float64' });
}

export function median(a: NDArray): NDArray {
  const { values } = materialize(a);
  const s = [...values].sort((x, y) => x - y);
  const data = createTypedArray('float64', 1);
  if (!s.length) data[0] = NaN;
  else if (s.length % 2) data[0] = s[(s.length - 1) / 2];
  else data[0] = (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  return new NDArray({ data, shape: [], dtype: 'float64' });
}

export function attachReductionMethods(): void {
  const proto = NDArray.prototype as unknown as Record<string, unknown>;
  proto.sum = function (this: NDArray, opts?: ReduceOpts): NDArray {
    return sum(this, opts);
  };
  proto.mean = function (this: NDArray, opts?: ReduceOpts): NDArray {
    return mean(this, opts);
  };
  proto.min = function (this: NDArray, opts?: ReduceOpts): NDArray {
    return min(this, opts);
  };
  proto.max = function (this: NDArray, opts?: ReduceOpts): NDArray {
    return max(this, opts);
  };
}
