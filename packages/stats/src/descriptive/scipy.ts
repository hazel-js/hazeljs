import { applyNanPolicy, toFloat64Array } from '../core/observations';
import type { ArrayInput, NanPolicy } from '../core/types';
import { ValidationError } from '../errors';
import { mad, meanAndVariance, quantileSorted, std, type DescribeOptions } from '.';

export type IqrOptions = { nanPolicy?: NanPolicy; range?: readonly [number, number] };
export type MedianAbsDeviationOptions = { nanPolicy?: NanPolicy; scale?: number | 'normal' };

/** Standard error of the mean. Uses sample variance by default. */
export function sem(input: ArrayInput, opts: DescribeOptions = {}): number {
  const ddof = validateDdof(opts.ddof ?? 1);
  const values = observations(input, opts.nanPolicy);
  return values.length < 2 ? NaN : std(values, ddof) / Math.sqrt(values.length);
}

/** Standardized scores in input order. The default is population variance. */
export function zscore(input: ArrayInput, opts: DescribeOptions = {}): Float64Array {
  const ddof = validateDdof(opts.ddof ?? 0);
  const data = toFloat64Array(input);
  const policy = opts.nanPolicy ?? 'propagate';
  const { values, hasNan } = applyNanPolicy(data, policy);
  const { mean, variance } = meanAndVariance(values, ddof);
  if ((policy === 'propagate' && hasNan) || variance === 0) {
    return new Float64Array(data.length).fill(NaN);
  }
  const scale = Math.sqrt(variance);
  return data.map((value) => (Number.isFinite(value) ? (value - mean) / scale : NaN));
}

export function iqr(input: ArrayInput, opts: IqrOptions = {}): number {
  const [a, b] = opts.range ?? [25, 75];
  if (![a, b].every((q) => q >= 0 && q <= 100)) {
    throw new ValidationError('Percentiles must be in [0, 100]');
  }
  const sorted = observations(input, opts.nanPolicy).slice().sort();
  return (
    quantileSorted(sorted, Math.max(a, b) / 100) - quantileSorted(sorted, Math.min(a, b) / 100)
  );
}

export function medianAbsDeviation(
  input: ArrayInput,
  opts: MedianAbsDeviationOptions = {}
): number {
  const scale = opts.scale === 'normal' ? 0.6744897501960817 : (opts.scale ?? 1);
  if (!Number.isFinite(scale) || scale <= 0)
    throw new ValidationError('Scale must be positive and finite');
  return mad(observations(input, opts.nanPolicy)) / scale;
}

function observations(input: ArrayInput, policy: NanPolicy = 'propagate'): Float64Array {
  const { values, hasNan } = applyNanPolicy(toFloat64Array(input), policy);
  return policy === 'propagate' && hasNan ? new Float64Array(0) : values;
}

function validateDdof(ddof: number): number {
  if (!Number.isInteger(ddof) || ddof < 0)
    throw new ValidationError('ddof must be a non-negative integer');
  return ddof;
}
