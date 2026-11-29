import type { ArrayInput, ConfidenceInterval, NanPolicy } from '../core/types';
import { applyNanPolicy, requireMinLength, toFloat64Array } from '../core/observations';
import { mean, variance } from '../descriptive';
import { normal } from '../distributions/normal';
import { studentt } from '../distributions/studentt';
import { ValidationError } from '../errors';

export type MeanCIOptions = {
  nanPolicy?: NanPolicy;
  /** Confidence level in (0,1). Default 0.95. */
  level?: number;
  ddof?: number;
};

/** Student-t CI for the mean. */
export function meanCI(input: ArrayInput, opts: MeanCIOptions = {}): ConfidenceInterval {
  const level = opts.level ?? 0.95;
  if (!(level > 0 && level < 1)) throw new ValidationError('level must be in (0,1)');
  const { values } = applyNanPolicy(toFloat64Array(input), opts.nanPolicy ?? 'omit');
  requireMinLength(values, 2, 'mean CI');
  const ddof = opts.ddof ?? 1;
  const n = values.length;
  const m = mean(values);
  const s = Math.sqrt(variance(values, ddof));
  const df = n - 1;
  const tcrit = studentt.ppf(1 - (1 - level) / 2, df);
  const half = tcrit * (s / Math.sqrt(n));
  return { low: m - half, high: m + half, level };
}

export type ProportionCIOptions = {
  level?: number;
};

/**
 * Wilson score interval for a binomial proportion.
 */
export function proportionCI(
  successes: number,
  n: number,
  opts: ProportionCIOptions = {}
): ConfidenceInterval {
  const level = opts.level ?? 0.95;
  if (!(n > 0) || successes < 0 || successes > n) {
    throw new ValidationError('invalid successes/n for proportion CI');
  }
  if (!(level > 0 && level < 1)) throw new ValidationError('level must be in (0,1)');
  const z = normal.ppf(1 - (1 - level) / 2);
  const phat = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (phat + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((phat * (1 - phat)) / n + z2 / (4 * n * n))) / denom;
  return { low: Math.max(0, center - half), high: Math.min(1, center + half), level };
}

export const confidence = {
  mean: meanCI,
  proportion: proportionCI,
};
