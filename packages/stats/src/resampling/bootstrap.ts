import { applyNanPolicy, requireMinLength, toFloat64Array } from '../core/observations';
import type { ArrayInput, ConfidenceInterval, NanPolicy } from '../core/types';
import { quantileSorted, std } from '../descriptive';
import { resolveRng } from '../distributions/rng';
import type { SampleOptions } from '../distributions/types';
import { NumericalError, ValidationError } from '../errors';

export type BootstrapOptions = Pick<SampleOptions, 'seed' | 'rng'> & {
  /** Number of same-size resamples drawn with replacement. Default 9999. */
  nResamples?: number;
  level?: number;
  method?: 'percentile' | 'basic';
  nanPolicy?: NanPolicy;
};

export type BootstrapResult = {
  estimate: number;
  standardError: number;
  confidenceInterval: ConfidenceInterval;
  /** Bootstrap statistics in draw order. */
  distribution: Float64Array;
  sampleSize: number;
};

export function bootstrap(
  input: ArrayInput,
  statistic: (sample: Float64Array) => number,
  opts: BootstrapOptions = {}
): BootstrapResult {
  const { nResamples = 9999, level = 0.95, method = 'percentile', nanPolicy = 'omit' } = opts;
  if (!Number.isSafeInteger(nResamples) || nResamples < 2) {
    throw new ValidationError('nResamples must be an integer of at least 2');
  }
  if (!(level > 0 && level < 1)) throw new ValidationError('level must be between 0 and 1');
  if (method !== 'percentile' && method !== 'basic')
    throw new ValidationError('Unknown bootstrap method');
  const { values, hasNan } = applyNanPolicy(toFloat64Array(input), nanPolicy);
  const sampleSize = values.length;
  if (nanPolicy === 'propagate' && hasNan) {
    return {
      estimate: NaN,
      standardError: NaN,
      confidenceInterval: { low: NaN, high: NaN, level },
      distribution: new Float64Array(nResamples).fill(NaN),
      sampleSize,
    };
  }
  requireMinLength(values, 2, 'bootstrap');
  const estimate = statistic(values.slice());
  if (!Number.isFinite(estimate))
    throw new NumericalError('Bootstrap statistic must return a finite number');

  const rng = resolveRng(opts);
  const distribution = new Float64Array(nResamples);
  for (let i = 0; i < nResamples; i++) {
    const indices = rng.integers({ low: 0, high: sampleSize, shape: sampleSize });
    const sample = new Float64Array(sampleSize);
    for (let j = 0; j < sampleSize; j++) sample[j] = values[Number(indices.get(j))];
    distribution[i] = statistic(sample);
    if (!Number.isFinite(distribution[i])) {
      throw new NumericalError('Bootstrap statistic returned a nonfinite resample value');
    }
  }
  const sorted = distribution.slice().sort();
  const tail = (1 - level) / 2;
  const lowerQuantile = quantileSorted(sorted, tail);
  const upperQuantile = quantileSorted(sorted, 1 - tail);
  const low = method === 'basic' ? estimate + (estimate - upperQuantile) : lowerQuantile;
  const high = method === 'basic' ? estimate + (estimate - lowerQuantile) : upperQuantile;
  const standardError = std(distribution);
  if (![low, high, standardError].every(Number.isFinite)) {
    throw new NumericalError('Bootstrap interval or standard error overflowed');
  }
  return {
    estimate,
    standardError,
    confidenceInterval: { low, high, level },
    distribution,
    sampleSize,
  };
}
