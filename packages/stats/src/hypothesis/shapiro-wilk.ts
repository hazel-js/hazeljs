import { applyNanPolicy, requireMinLength, toFloat64Array } from '../core/observations';
import { makeTestResult } from '../core/result';
import type { ArrayInput, StatisticalTestResult } from '../core/types';
import { mean } from '../descriptive';
import { normal } from '../distributions/normal';
import { significanceLevel } from './phase-two-options';
import type { InferenceOptions } from './phase-two-options';

// Royston (1995), Algorithm AS R94. doi:10.2307/2986146.
const outerWeight = [0, 0.221157, -0.147981, -2.07119, 4.434685, -2.706056];
const secondWeight = [0, 0.042981, -0.293762, -1.752461, 5.682633, -3.582633];
const smallMean = [0.544, -0.39978, 0.025054, -0.0006714];
const smallLogScale = [1.3822, -0.77857, 0.062767, -0.0020322];
const largeMean = [-1.5861, -0.31082, -0.083751, 0.0038915];
const largeLogScale = [-0.4803, -0.082676, 0.0030302];

export function shapiroWilk(input: ArrayInput, opts: InferenceOptions = {}): StatisticalTestResult {
  const { values, hasNan } = applyNanPolicy(toFloat64Array(input), opts.nanPolicy);
  const n = values.length;
  const common = {
    alpha: significanceLevel(opts.alpha),
    sampleSize: n,
    assumptions: ['independent observations', 'continuous data'],
    metadata: { method: n === 3 ? 'exact' : 'royston' },
  };
  if (opts.nanPolicy === 'propagate' && hasNan) {
    return makeTestResult({
      ...common,
      statistic: NaN,
      pValue: undefined,
      warnings: ['Nonfinite observations'],
    });
  }
  requireMinLength(values, 3, 'Shapiro–Wilk test');
  const sorted = values.slice().sort();
  const min = sorted[0];
  const max = sorted[n - 1];
  if (min === max) {
    return makeTestResult({
      ...common,
      statistic: NaN,
      pValue: undefined,
      warnings: ['All observations are identical'],
    });
  }
  const range = max - min;
  const scale = Math.max(Math.abs(min), Math.abs(max));
  const scaled = sorted.map((value) =>
    Number.isFinite(range) ? (value - min) / range : value / scale - min / scale
  );
  const center = mean(scaled);
  const norm = Math.sqrt(scaled.reduce((sum, value) => sum + (value - center) ** 2, 0));
  const weights = shapiroWeights(n);
  const projection = weights.reduce(
    (sum, weight, i) => sum + weight * (scaled[n - 1 - i] - scaled[i]),
    0
  );
  const ratio = Math.min(1, projection / norm);
  const complement = (1 - ratio) * (1 + ratio);
  const statistic = n === 3 ? Math.max(0.75, 1 - complement) : 1 - complement;
  return makeTestResult({
    ...common,
    statistic,
    pValue: shapiroPValue(n, statistic, complement),
    warnings: n > 5000 ? ['Shapiro–Wilk p-values may be inaccurate above 5000 observations'] : [],
  });
}

function shapiroWeights(n: number): Float64Array {
  if (n === 3) return Float64Array.of(Math.SQRT1_2);
  const scores = Float64Array.from(
    { length: Math.floor(n / 2) },
    (_, i) => -normal.ppf((i + 0.625) / (n + 0.25))
  );
  const norm = Math.sqrt(2 * scores.reduce((sum, score) => sum + score ** 2, 0));
  const invSqrtN = 1 / Math.sqrt(n);
  const adjusted = [scores[0] / norm + polynomial(outerWeight, invSqrtN)];
  if (n > 5) adjusted.push(scores[1] / norm + polynomial(secondWeight, invSqrtN));
  const remaining = scores.slice(adjusted.length);
  const remainingNorm = 2 * remaining.reduce((sum, score) => sum + score ** 2, 0);
  const remainingWeight = 1 - 2 * adjusted.reduce((sum, weight) => sum + weight ** 2, 0);
  const scale = Math.sqrt(remainingWeight / remainingNorm);
  return scores.map((score, i) => adjusted[i] ?? score * scale);
}

function polynomial(coefficients: number[], x: number): number {
  return coefficients.reduceRight((sum, coefficient) => sum * x + coefficient, 0);
}

function shapiroPValue(n: number, statistic: number, complement: number): number {
  if (n === 3) return 1 - (6 / Math.PI) * Math.acos(Math.sqrt(statistic));
  const logComplement = Math.log(complement);
  if (n <= 11) {
    const limit = -2.273 + 0.459 * n;
    if (logComplement >= limit) return 1e-19;
    return normal.sf(
      (-Math.log(limit - logComplement) - polynomial(smallMean, n)) /
        Math.exp(polynomial(smallLogScale, n))
    );
  }
  const logN = Math.log(n);
  return normal.sf(
    (logComplement - polynomial(largeMean, logN)) / Math.exp(polynomial(largeLogScale, logN))
  );
}
