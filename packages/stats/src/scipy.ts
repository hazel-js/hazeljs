import type { ArrayInput, StatisticalTestResult } from './core';
import {
  anovaOneWay,
  chiSquareIndependence,
  mannWhitneyU,
  shapiroWilk,
  ttestIndependent,
  ttestOneSample,
  ttestPaired,
} from './hypothesis';
import type {
  ChiSquareOptions,
  InferenceOptions,
  MannWhitneyOptions,
  TTestOptions,
} from './hypothesis';

export function ttest_1samp(
  input: ArrayInput,
  populationMean: number,
  opts: Omit<TTestOptions, 'mu' | 'equalVariance'> = {}
): StatisticalTestResult {
  return ttestOneSample(input, {
    ...opts,
    mu: populationMean,
    nanPolicy: opts.nanPolicy ?? 'propagate',
  });
}

export function ttest_ind(
  a: ArrayInput,
  b: ArrayInput,
  opts: Omit<TTestOptions, 'mu'> = {}
): StatisticalTestResult {
  return ttestIndependent(a, b, {
    ...opts,
    equalVariance: opts.equalVariance ?? true,
    nanPolicy: opts.nanPolicy ?? 'propagate',
  });
}

export function ttest_rel(
  a: ArrayInput,
  b: ArrayInput,
  opts: Omit<TTestOptions, 'mu' | 'equalVariance'> = {}
): StatisticalTestResult {
  return ttestPaired(a, b, { ...opts, nanPolicy: opts.nanPolicy ?? 'propagate' });
}

export function f_oneway(...groups: ArrayInput[]): StatisticalTestResult {
  return anovaOneWay(groups, { nanPolicy: 'propagate' });
}

export function chi2_contingency(
  table: number[][],
  opts: ChiSquareOptions = {}
): StatisticalTestResult {
  return chiSquareIndependence(table, { ...opts, correction: opts.correction ?? true });
}

export function shapiro(input: ArrayInput, opts: InferenceOptions = {}): StatisticalTestResult {
  return shapiroWilk(input, { ...opts, nanPolicy: opts.nanPolicy ?? 'propagate' });
}

/** Use the asymptotic method with tie and continuity correction. */
export function mannwhitneyu(
  a: ArrayInput,
  b: ArrayInput,
  opts: MannWhitneyOptions = {}
): StatisticalTestResult {
  return mannWhitneyU(a, b, { ...opts, nanPolicy: opts.nanPolicy ?? 'propagate' });
}

export {
  sem,
  zscore,
  iqr,
  medianAbsDeviation,
  medianAbsDeviation as median_abs_deviation,
} from './descriptive/scipy';
export type { IqrOptions, MedianAbsDeviationOptions } from './descriptive/scipy';
export { rankdata } from './descriptive/rank';
export type { RankMethod, RankOptions } from './descriptive/rank';
