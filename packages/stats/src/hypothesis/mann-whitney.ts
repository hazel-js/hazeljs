import { applyNanPolicy, requireMinLength, toFloat64Array } from '../core/observations';
import { makeTestResult } from '../core/result';
import type { Alternative, ArrayInput, StatisticalTestResult } from '../core/types';
import { normal } from '../distributions/normal';
import { ValidationError } from '../errors';
import { significanceLevel } from './phase-two-options';
import type { InferenceOptions } from './phase-two-options';

export type MannWhitneyOptions = InferenceOptions & {
  alternative?: Alternative;
  /** Apply the continuity correction. Default true. */
  continuity?: boolean;
};

/** Mann–Whitney U test with a tie-corrected normal approximation. */
export function mannWhitneyU(
  x: ArrayInput,
  y: ArrayInput,
  opts: MannWhitneyOptions = {}
): StatisticalTestResult {
  const a = applyNanPolicy(toFloat64Array(x), opts.nanPolicy);
  const b = applyNanPolicy(toFloat64Array(y), opts.nanPolicy);
  const alternative = opts.alternative ?? 'two-sided';
  if (!['two-sided', 'less', 'greater'].includes(alternative)) {
    throw new ValidationError('Unknown Mann–Whitney alternative');
  }
  const alpha = significanceLevel(opts.alpha);
  const nx = a.values.length;
  const ny = b.values.length;
  const n = nx + ny;
  const common = {
    alternative,
    alpha,
    sampleSize: [nx, ny] as [number, number],
    assumptions: ['independent samples', 'ordinal or continuous observations'],
    metadata: { method: 'asymptotic', continuity: opts.continuity !== false },
  };
  if (opts.nanPolicy === 'propagate' && (a.hasNan || b.hasNan)) {
    return makeTestResult({
      ...common,
      statistic: NaN,
      pValue: undefined,
      warnings: ['Nonfinite observations'],
    });
  }
  requireMinLength(a.values, 1, 'Mann–Whitney first sample');
  requireMinLength(b.values, 1, 'Mann–Whitney second sample');
  const ranked = Array.from(a.values, (value) => ({ value, first: true }))
    .concat(Array.from(b.values, (value) => ({ value, first: false })))
    .sort((left, right) => left.value - right.value);

  let rankSum = 0;
  let ties = 0;
  for (let start = 0; start < n;) {
    let end = start + 1;
    while (end < n && ranked[start].value === ranked[end].value) end++;
    const tieSize = end - start;
    ties += tieSize ** 3 - tieSize;
    const rank = (start + 1 + end) / 2;
    for (let i = start; i < end; i++) if (ranked[i].first) rankSum += rank;
    start = end;
  }
  const statistic = rankSum - (nx * (nx + 1)) / 2;
  const variance = ((nx * ny) / 12) * (n + 1 - ties / (n * (n - 1)));
  if (variance <= 0) {
    return makeTestResult({
      ...common,
      statistic,
      pValue: undefined,
      warnings: ['All observations are tied'],
    });
  }
  const centered = statistic - (nx * ny) / 2;
  const tail =
    alternative === 'two-sided'
      ? Math.abs(centered)
      : alternative === 'less'
        ? -centered
        : centered;
  const z = (tail - (opts.continuity === false ? 0 : 0.5)) / Math.sqrt(variance);
  return makeTestResult({
    ...common,
    statistic,
    pValue: (alternative === 'two-sided' ? 2 : 1) * normal.sf(z),
    warnings:
      Math.min(nx, ny) < 8 ? ['The normal approximation may be inaccurate for small samples'] : [],
  });
}
