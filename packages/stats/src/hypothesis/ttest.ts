import type { Alternative, ArrayInput, NanPolicy, StatisticalTestResult } from '../core/types';
import { applyNanPolicy, requireMinLength, toFloat64Array } from '../core/observations';
import { makeTestResult } from '../core/result';
import { meanAndVariance } from '../descriptive';
import { studentt, studentTPValue } from '../distributions/studentt';
import { effectSizesFromPooledVariance } from '../effect-size';
import { ValidationError } from '../errors';

export type TTestOptions = {
  nanPolicy?: NanPolicy;
  alternative?: Alternative;
  alpha?: number;
  /** Population mean under H0 for one-sample / paired. Default 0. */
  mu?: number;
  /** If true, use Student's t (pooled). Default false → Welch. */
  equalVariance?: boolean;
};

export function ttestOneSample(input: ArrayInput, opts: TTestOptions = {}): StatisticalTestResult {
  const { values, hasNan } = applyNanPolicy(toFloat64Array(input), opts.nanPolicy ?? 'omit');
  if (opts.nanPolicy === 'propagate' && hasNan) {
    return makeTestResult({
      statistic: NaN,
      pValue: undefined,
      alternative: opts.alternative,
      alpha: opts.alpha,
      sampleSize: values.length,
      warnings: ['Nonfinite observations'],
    });
  }
  requireMinLength(values, 2, 'one-sample t-test');
  const mu = opts.mu ?? 0;
  const alternative = opts.alternative ?? 'two-sided';
  const n = values.length;
  const { mean: m, variance } = meanAndVariance(values);
  const s = Math.sqrt(variance);
  const se = s / Math.sqrt(n);
  const t = (m - mu) / se;
  const df = n - 1;
  const pValue = studentTPValue(t, df, alternative);
  const tcrit = studentt.ppf(1 - (opts.alpha ?? 0.05) / 2, df);
  return makeTestResult({
    statistic: t,
    pValue,
    alternative,
    alpha: opts.alpha,
    sampleSize: n,
    degreesOfFreedom: df,
    confidenceInterval: {
      low: m - tcrit * se,
      high: m + tcrit * se,
      level: 1 - (opts.alpha ?? 0.05),
    },
    assumptions: ['i.i.d. observations', 'approximate normality'],
    metadata: { mean: m, mu },
  });
}

export function ttestIndependent(
  xIn: ArrayInput,
  yIn: ArrayInput,
  opts: TTestOptions = {}
): StatisticalTestResult {
  const nanPolicy = opts.nanPolicy ?? 'omit';
  const { values: x, hasNan: missingX } = applyNanPolicy(toFloat64Array(xIn), nanPolicy);
  const { values: y, hasNan: missingY } = applyNanPolicy(toFloat64Array(yIn), nanPolicy);
  if (nanPolicy === 'propagate' && (missingX || missingY)) {
    return makeTestResult({
      statistic: NaN,
      pValue: undefined,
      alternative: opts.alternative,
      alpha: opts.alpha,
      sampleSize: [x.length, y.length],
      warnings: ['Nonfinite observations'],
    });
  }
  requireMinLength(x, 2, 'independent t-test x');
  requireMinLength(y, 2, 'independent t-test y');
  const alternative = opts.alternative ?? 'two-sided';
  const equalVariance = opts.equalVariance === true;
  const nx = x.length;
  const ny = y.length;
  const { mean: mx, variance: vx } = meanAndVariance(x);
  const { mean: my, variance: vy } = meanAndVariance(y);
  const difference = mx - my;
  const pooledDf = nx + ny - 2;
  const pooledVariance = ((nx - 1) * vx + (ny - 1) * vy) / pooledDf;

  let df: number;
  let se: number;
  const warnings: string[] = [];

  if (equalVariance) {
    se = Math.sqrt(pooledVariance * (1 / nx + 1 / ny));
    df = pooledDf;
  } else {
    // Welch
    const sex = vx / nx;
    const sey = vy / ny;
    se = Math.sqrt(sex + sey);
    const scale = Math.max(sex, sey);
    const wx = sex / scale;
    const wy = sey / scale;
    df =
      scale > 0 && Number.isFinite(scale)
        ? (wx + wy) ** 2 / (wx ** 2 / (nx - 1) + wy ** 2 / (ny - 1))
        : pooledDf;
  }

  const t = difference / se;
  const pValue = studentTPValue(t, df, alternative);
  const alpha = opts.alpha ?? 0.05;
  const tcrit = studentt.ppf(1 - alpha / 2, df);
  const { d, g } = effectSizesFromPooledVariance(difference, pooledVariance, pooledDf);

  if (!equalVariance) {
    warnings.push('Welch unequal-variance t-test (default)');
  }

  return makeTestResult({
    statistic: t,
    pValue,
    alternative,
    alpha,
    sampleSize: [nx, ny],
    degreesOfFreedom: df,
    confidenceInterval: {
      low: difference - tcrit * se,
      high: difference + tcrit * se,
      level: 1 - alpha,
    },
    effectSize: { name: "Cohen's d", value: d },
    assumptions: equalVariance
      ? ['independent samples', 'equal variance', 'approximate normality']
      : ['independent samples', 'Welch df approximation', 'approximate normality'],
    warnings,
    metadata: {
      meanX: mx,
      meanY: my,
      equalVariance,
      hedgesG: g,
    },
  });
}

export function ttestPaired(
  xIn: ArrayInput,
  yIn: ArrayInput,
  opts: TTestOptions = {}
): StatisticalTestResult {
  const x = toFloat64Array(xIn);
  const y = toFloat64Array(yIn);
  if (x.length !== y.length)
    throw new ValidationError('paired t-test requires equal-length samples');
  const diff = new Float64Array(x.length);
  for (let i = 0; i < x.length; i++) diff[i] = x[i]! - y[i]!;
  const res = ttestOneSample(diff, opts);
  return {
    ...res,
    assumptions: ['paired differences i.i.d.', 'approximate normality of differences'],
    metadata: { ...res.metadata, paired: true },
  };
}
