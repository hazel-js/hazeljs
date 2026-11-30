import { coerceScalar, createTypedArray } from '../core/dtype';
import type { Scalar } from '../core/dtype';
import { NDArray } from '../core/ndarray';
import { mean, median, min, max, std, variance, sum } from '../reduction';

export type DescribeResult = {
  count: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  variance: number;
  std: number;
};

/** Population variance (ddof=0) unless overridden. */
export function describe(a: NDArray, opts?: { ddof?: number }): DescribeResult {
  const ddof = opts?.ddof ?? 0;
  const m = Number(mean(a).get());
  const med = Number(median(a).get());
  const mn = Number(min(a).get());
  const mx = Number(max(a).get());
  const v = Number(variance(a, { ddof }).get());
  const s = Number(std(a, { ddof }).get());
  return {
    count: a.size,
    mean: m,
    median: med,
    min: mn,
    max: mx,
    variance: v,
    std: s,
  };
}

export function quantile(a: NDArray, q: number): NDArray {
  if (q < 0 || q > 1) throw new Error('quantile q must be in [0, 1]');
  const s = Array.from(a.values(), asFloat64).sort((x, y) => x - y);
  const data = createTypedArray('float64', 1);
  if (!s.length) {
    data[0] = NaN;
  } else {
    const pos = q * (s.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    data[0] = lo === hi ? s[lo] : s[lo] * (1 - (pos - lo)) + s[hi] * (pos - lo);
  }
  return new NDArray({ data, shape: [], dtype: 'float64' });
}

export function percentile(a: NDArray, p: number): NDArray {
  return quantile(a, p / 100);
}

export function cov(a: NDArray, b: NDArray): number {
  const x = Array.from(a.values(), asFloat64);
  const y = Array.from(b.values(), asFloat64);
  if (x.length !== y.length || !x.length) return NaN;
  const mx = x.reduce((p, v) => p + v, 0) / x.length;
  const my = y.reduce((p, v) => p + v, 0) / y.length;
  let s = 0;
  for (let i = 0; i < x.length; i++) s += (x[i] - mx) * (y[i] - my);
  return s / x.length;
}

export function corrcoef(a: NDArray, b: NDArray): number {
  const c = cov(a, b);
  const sa = Number(std(a).get());
  const sb = Number(std(b).get());
  return sa && sb ? c / (sa * sb) : NaN;
}

export const stats = {
  describe,
  quantile,
  percentile,
  cov,
  corrcoef,
  mean,
  median,
  min,
  max,
  std,
  variance,
  sum,
};

function asFloat64(value: Scalar): number {
  return Number(coerceScalar(value, 'float64'));
}
