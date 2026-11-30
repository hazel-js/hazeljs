import type { Alternative, StatisticalTestResult } from '../core/types';
import { makeTestResult, twoTailedFromOne } from '../core/result';
import { normal } from '../distributions/normal';
import { ValidationError } from '../errors';
import { proportionCI } from '../confidence';

export type ProportionOptions = {
  alternative?: Alternative;
  alpha?: number;
};

/** One-sample z-test for a proportion (H0: p = p0). */
export function proportionOne(
  successes: number,
  n: number,
  p0: number,
  opts: ProportionOptions = {}
): StatisticalTestResult {
  if (!(n > 0) || successes < 0 || successes > n) throw new ValidationError('invalid successes/n');
  if (!(p0 >= 0 && p0 <= 1)) throw new ValidationError('p0 must be in [0,1]');
  const alternative = opts.alternative ?? 'two-sided';
  const phat = successes / n;
  const se = Math.sqrt((p0 * (1 - p0)) / n);
  const z = se === 0 ? 0 : (phat - p0) / se;
  let pValue: number;
  if (alternative === 'two-sided') pValue = twoTailedFromOne(normal.cdf(z));
  else if (alternative === 'greater') pValue = normal.sf(z);
  else pValue = normal.cdf(z);

  return makeTestResult({
    statistic: z,
    pValue,
    alternative,
    alpha: opts.alpha,
    sampleSize: n,
    confidenceInterval: proportionCI(successes, n, { level: 1 - (opts.alpha ?? 0.05) }),
    assumptions: ['binomial trials', 'normal approximation'],
    metadata: { phat, p0 },
  });
}

/** Two-sample z-test for proportions (pooled under H0: p1 = p2). */
export function proportionTwo(
  successes1: number,
  n1: number,
  successes2: number,
  n2: number,
  opts: ProportionOptions = {}
): StatisticalTestResult {
  if (
    !(n1 > 0 && n2 > 0) ||
    successes1 < 0 ||
    successes1 > n1 ||
    successes2 < 0 ||
    successes2 > n2
  ) {
    throw new ValidationError('invalid successes/n for two-proportion test');
  }
  const alternative = opts.alternative ?? 'two-sided';
  const p1 = successes1 / n1;
  const p2 = successes2 / n2;
  const pPool = (successes1 + successes2) / (n1 + n2);
  const se = Math.sqrt(pPool * (1 - pPool) * (1 / n1 + 1 / n2));
  const z = se === 0 ? 0 : (p1 - p2) / se;
  let pValue: number;
  if (alternative === 'two-sided') pValue = twoTailedFromOne(normal.cdf(z));
  else if (alternative === 'greater') pValue = normal.sf(z);
  else pValue = normal.cdf(z);

  return makeTestResult({
    statistic: z,
    pValue,
    alternative,
    alpha: opts.alpha,
    sampleSize: [n1, n2],
    assumptions: ['independent binomial samples', 'normal approximation'],
    metadata: { p1, p2, pPool },
  });
}
