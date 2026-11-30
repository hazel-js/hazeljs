import type { ArrayInput, DescribeResult, NanPolicy } from '../core/types';
import { applyNanPolicy, requireMinLength, toFloat64Array } from '../core/observations';
import { ValidationError } from '../errors';

export type DescribeOptions = {
  nanPolicy?: NanPolicy;
  /** Degrees of freedom for variance/std. Default 1 (sample). */
  ddof?: number;
};

function sortedCopy(values: Float64Array): Float64Array {
  const s = Float64Array.from(values);
  s.sort();
  return s;
}

/** Linear (Hyndman–Fan type 7) quantile on a sorted array. */
export function quantileSorted(sorted: Float64Array, q: number): number {
  if (!(q >= 0 && q <= 1)) throw new ValidationError('q must be in [0, 1]');
  const n = sorted.length;
  if (n === 0) return NaN;
  if (n === 1) return sorted[0]!;
  const pos = (n - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo]!;
  const w = pos - lo;
  return sorted[lo]! * (1 - w) + sorted[hi]! * w;
}

export function mean(values: Float64Array): number {
  let s = 0;
  for (let i = 0; i < values.length; i++) s += values[i]!;
  return s / values.length;
}

export function variance(values: Float64Array, ddof = 1): number {
  if (values.length <= ddof) return NaN;
  return sumSquaredDeviations(values, mean(values)) / (values.length - ddof);
}

/** Compute the mean and centered variance with two passes over the same sample. */
export function meanAndVariance(
  values: Float64Array,
  ddof = 1
): { mean: number; variance: number } {
  const average = mean(values);
  const variance =
    values.length <= ddof ? NaN : sumSquaredDeviations(values, average) / (values.length - ddof);
  return { mean: average, variance };
}

function sumSquaredDeviations(values: Float64Array, average: number): number {
  const n = values.length;
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const d = values[i] - average;
    ss += d * d;
  }
  return ss;
}

export function std(values: Float64Array, ddof = 1): number {
  return Math.sqrt(variance(values, ddof));
}

function moment(values: Float64Array, m: number, order: number): number {
  let s = 0;
  for (let i = 0; i < values.length; i++) {
    s += (values[i]! - m) ** order;
  }
  return s / values.length;
}

/** Excess kurtosis (Fisher). */
export function kurtosis(values: Float64Array): number {
  const n = values.length;
  if (n < 4) return NaN;
  const m = mean(values);
  const m2 = moment(values, m, 2);
  if (m2 === 0) return NaN;
  const m4 = moment(values, m, 4);
  return m4 / (m2 * m2) - 3;
}

export function skewness(values: Float64Array): number {
  const n = values.length;
  if (n < 3) return NaN;
  const m = mean(values);
  const m2 = moment(values, m, 2);
  if (m2 === 0) return NaN;
  const m3 = moment(values, m, 3);
  return m3 / Math.pow(m2, 1.5);
}

export function mad(values: Float64Array): number {
  const sorted = sortedCopy(values);
  const med = quantileSorted(sorted, 0.5);
  if (Number.isFinite(sorted[0]) && Number.isFinite(sorted[sorted.length - 1])) {
    return medianDeviationSorted(sorted, med);
  }
  const deviations = values.map((value) => Math.abs(value - med));
  return quantileSorted(deviations.sort(), 0.5);
}

function medianDeviationSorted(sorted: Float64Array, median: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (sorted[mid] < median) lo = mid + 1;
    else hi = mid;
  }
  // Deviations increase in both directions away from the median.
  let left = lo - 1;
  let right = lo;
  let leftDeviation = left >= 0 ? median - sorted[left] : Infinity;
  let rightDeviation = right < sorted.length ? sorted[right] - median : Infinity;
  let previous = 0;
  let deviation = 0;
  const upper = Math.floor(sorted.length / 2);
  for (let i = 0; i <= upper; i++) {
    previous = deviation;
    if (right === sorted.length || (left >= 0 && leftDeviation <= rightDeviation)) {
      deviation = leftDeviation;
      left--;
      leftDeviation = left >= 0 ? median - sorted[left] : Infinity;
    } else {
      deviation = rightDeviation;
      right++;
      rightDeviation = right < sorted.length ? sorted[right] - median : Infinity;
    }
  }
  return Math.abs(sorted.length % 2 === 0 ? previous * 0.5 + deviation * 0.5 : deviation);
}

export function describe(input: ArrayInput, opts: DescribeOptions = {}): DescribeResult {
  const ddof = opts.ddof ?? 1;
  const raw = toFloat64Array(input);
  const { values, hasNan } = applyNanPolicy(raw, opts.nanPolicy ?? 'omit');
  if (hasNan && (opts.nanPolicy ?? 'omit') === 'propagate') {
    return describeMissing(raw.length, ddof);
  }
  requireMinLength(values, 1, 'describe');
  const sorted = sortedCopy(values);
  const n = values.length;
  const average = mean(values);
  const median = quantileSorted(sorted, 0.5);
  let sum2 = 0;
  let sum3 = 0;
  let sum4 = 0;
  for (let i = 0; i < n; i++) {
    const delta = values[i] - average;
    const squared = delta * delta;
    sum2 += squared;
    sum3 += squared * delta;
    sum4 += squared * squared;
  }
  const m2 = sum2 / n;
  return describeFromSummary(
    {
      count: n,
      mean: average,
      median,
      min: sorted[0]!,
      max: sorted[sorted.length - 1]!,
      variance: n <= ddof ? NaN : sum2 / (n - ddof),
      q1: quantileSorted(sorted, 0.25),
      q3: quantileSorted(sorted, 0.75),
      skewness: n < 3 || m2 === 0 ? NaN : sum3 / n / Math.pow(m2, 1.5),
      kurtosis: n < 4 || m2 === 0 ? NaN : sum4 / n / (m2 * m2) - 3,
      mad: medianDeviationSorted(sorted, median),
    },
    ddof
  );
}

type DescribeSummary = Omit<DescribeResult, 'range' | 'std' | 'iqr' | 'sem' | 'ddof'>;

export function describeFromSummary(summary: DescribeSummary, ddof: number): DescribeResult {
  const { count, mean, median, min, max, variance, q1, q3, skewness, kurtosis, mad } = summary;
  const std = Math.sqrt(variance);
  return {
    count,
    mean,
    median,
    min,
    max,
    range: max - min,
    variance,
    std,
    q1,
    q3,
    iqr: q3 - q1,
    sem: std / Math.sqrt(count),
    skewness,
    kurtosis,
    mad,
    ddof,
  };
}

export function describeMissing(count: number, ddof: number): DescribeResult {
  return describeFromSummary(
    {
      count,
      mean: NaN,
      median: NaN,
      min: NaN,
      max: NaN,
      variance: NaN,
      q1: NaN,
      q3: NaN,
      skewness: NaN,
      kurtosis: NaN,
      mad: NaN,
    },
    ddof
  );
}
