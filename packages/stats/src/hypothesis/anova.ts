import { applyNanPolicy, requireMinLength, toFloat64Array } from '../core/observations';
import { makeTestResult } from '../core/result';
import type { ArrayInput, StatisticalTestResult } from '../core/types';
import { f } from '../distributions/f';
import { InsufficientDataError } from '../errors';
import { significanceLevel } from './phase-two-options';
import type { InferenceOptions } from './phase-two-options';

export function anovaOneWay(
  groups: readonly ArrayInput[],
  opts: InferenceOptions = {}
): StatisticalTestResult {
  const alpha = significanceLevel(opts.alpha);
  if (groups.length < 2) throw new InsufficientDataError('ANOVA requires at least two groups');
  const samples = groups.map((group) => applyNanPolicy(toFloat64Array(group), opts.nanPolicy));
  const groupSizes = samples.map(({ values }) => values.length);
  const sampleSize = groupSizes.reduce((sum, size) => sum + size, 0);
  const dfBetween = groups.length - 1;
  const dfWithin = sampleSize - groups.length;
  const common = {
    alpha,
    sampleSize,
    degreesOfFreedom: dfBetween,
    metadata: { dfBetween, dfWithin, groupSizes },
    assumptions: [
      'independent observations',
      'equal group variances',
      'approximately normal residuals',
    ],
  };
  if (opts.nanPolicy === 'propagate' && samples.some(({ hasNan }) => hasNan)) {
    return makeTestResult({
      ...common,
      statistic: NaN,
      pValue: undefined,
      warnings: ['Nonfinite observations'],
    });
  }
  for (const { values } of samples) requireMinLength(values, 1, 'ANOVA group');
  if (dfWithin < 1)
    throw new InsufficientDataError('ANOVA requires positive residual degrees of freedom');

  let min = Infinity;
  let max = -Infinity;
  for (const { values } of samples) {
    for (const value of values) {
      min = Math.min(value, min);
      max = Math.max(value, max);
    }
  }
  if (min === max) {
    return makeTestResult({
      ...common,
      statistic: NaN,
      pValue: undefined,
      warnings: ['All observations are identical'],
    });
  }
  // F and eta squared are invariant under a common shift and scale.
  const range = max - min;
  const scale = Math.max(Math.abs(min), Math.abs(max));
  const normalized = samples.map(({ values }) =>
    values.map((value) =>
      Number.isFinite(range) ? (value - min) / range : value / scale - min / scale
    )
  );
  const means = normalized.map((values) => {
    const origin = values[0];
    return origin + values.reduce((sum, value) => sum + (value - origin), 0) / values.length;
  });
  const grandMean = means.reduce((sum, value, i) => sum + value * groupSizes[i], 0) / sampleSize;
  let between = 0;
  let within = 0;
  for (let i = 0; i < means.length; i++) {
    between += groupSizes[i] * (means[i] - grandMean) ** 2;
    for (const value of normalized[i]) within += (value - means[i]) ** 2;
  }
  const statistic = within === 0 ? Infinity : between / dfBetween / (within / dfWithin);
  return makeTestResult({
    ...common,
    statistic,
    pValue: f.sf(statistic, dfBetween, dfWithin),
    effectSize: { name: 'Eta squared', value: between / (between + within) },
    warnings: within === 0 ? ['Within-group variance is zero'] : [],
  });
}
