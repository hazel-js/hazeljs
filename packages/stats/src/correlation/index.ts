import type { ArrayInput, Alternative, NanPolicy, StatisticalTestResult } from '../core/types';
import { requireMinLength, toFloat64Array } from '../core/observations';
import { makeTestResult } from '../core/result';
import { ValidationError } from '../errors';
import { studentTPValue } from '../distributions/studentt';
import { rankValues } from '../descriptive/rank';

export type CorrOptions = {
  nanPolicy?: NanPolicy;
  alternative?: Alternative;
  alpha?: number;
};

function pairwiseClean(
  x: Float64Array,
  y: Float64Array,
  nanPolicy: NanPolicy
): { a: Float64Array; b: Float64Array } {
  if (x.length !== y.length) throw new ValidationError('x and y must have the same length');
  if (nanPolicy === 'raise') {
    for (let i = 0; i < x.length; i++) {
      if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) {
        throw new ValidationError('NaN/Inf values present and nanPolicy is "raise"');
      }
    }
    return { a: x, b: y };
  }
  if (nanPolicy === 'propagate') {
    return { a: x, b: y };
  }
  let n = 0;
  for (let i = 0; i < x.length; i++) {
    if (Number.isFinite(x[i]) && Number.isFinite(y[i])) n++;
  }
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < x.length; i++) {
    if (Number.isFinite(x[i]) && Number.isFinite(y[i])) {
      a[j] = x[i]!;
      b[j] = y[i]!;
      j++;
    }
  }
  return { a, b };
}

export function pearsonr(
  xIn: ArrayInput,
  yIn: ArrayInput,
  opts: CorrOptions = {}
): StatisticalTestResult {
  const nanPolicy = opts.nanPolicy ?? 'omit';
  const { a, b } = pairwiseClean(toFloat64Array(xIn), toFloat64Array(yIn), nanPolicy);
  if (nanPolicy === 'propagate') {
    for (let i = 0; i < a.length; i++) {
      if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) {
        return makeTestResult({
          statistic: NaN,
          pValue: NaN,
          alternative: opts.alternative ?? 'two-sided',
          alpha: opts.alpha,
          sampleSize: a.length,
          assumptions: ['linear association', 'approximate normality for p-value'],
          warnings: ['NaN propagated'],
        });
      }
    }
  }
  requireMinLength(a, 3, 'pearson');
  const n = a.length;
  const originX = a[0];
  const originY = b[0];
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += a[i] - originX;
    sy += b[i] - originY;
  }
  const mx = sx / n;
  const my = sy / n;
  let num = 0;
  let dx2 = 0;
  let dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = a[i] - originX - mx;
    const dy = b[i] - originY - my;
    num += dx * dy;
    dx2 += dx * dx;
    dy2 += dy * dy;
  }
  const product = dx2 * dy2;
  const den =
    product > 0 && Number.isFinite(product) ? Math.sqrt(product) : Math.sqrt(dx2) * Math.sqrt(dy2);
  const r = den > 0 && Number.isFinite(den) ? Math.max(-1, Math.min(1, num / den)) : NaN;
  const df = n - 2;
  const t = r * Math.sqrt(df / (1 - r * r));
  const alternative = opts.alternative ?? 'two-sided';
  const pValue = studentTPValue(t, df, alternative);
  return makeTestResult({
    statistic: r,
    pValue,
    alternative,
    alpha: opts.alpha,
    sampleSize: n,
    degreesOfFreedom: df,
    assumptions: ['linear association', 'approximate bivariate normality for inference'],
    metadata: { tStatistic: t },
  });
}

export function spearmanr(
  xIn: ArrayInput,
  yIn: ArrayInput,
  opts: CorrOptions = {}
): StatisticalTestResult {
  const nanPolicy = opts.nanPolicy ?? 'omit';
  const { a, b } = pairwiseClean(toFloat64Array(xIn), toFloat64Array(yIn), nanPolicy);
  const propagate =
    nanPolicy === 'propagate' && (!a.every(Number.isFinite) || !b.every(Number.isFinite));
  if (!propagate) requireMinLength(a, 3, 'spearman');
  const res = propagate ? pearsonr(a, b, opts) : pearsonr(rankValues(a), rankValues(b), opts);
  return {
    ...res,
    assumptions: ['monotonic association', 'rank transform + Pearson inference'],
    metadata: { ...res.metadata, method: 'spearman' },
  };
}

export const correlation = {
  pearson: pearsonr,
  spearman: spearmanr,
};
