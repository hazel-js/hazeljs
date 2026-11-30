/**
 * @hazeljs/stats — statistical computing for TypeScript.
 */

export type {
  ArrayInput,
  NanPolicy,
  Alternative,
  StatsOptions,
  ConfidenceInterval,
  EffectSizeResult,
  StatisticalTestResult,
  DescribeResult,
} from './core';
export { toFloat64Array, applyNanPolicy } from './core';

export { StatsError, ValidationError, InsufficientDataError, NumericalError } from './errors';

export {
  describe,
  mean,
  meanAndVariance,
  variance,
  std,
  skewness,
  kurtosis,
  mad,
  quantileSorted,
} from './descriptive';
export type { DescribeOptions } from './descriptive';
export * from './scipy';

export { correlation, pearsonr, spearmanr } from './correlation';
export type { CorrOptions } from './correlation';

export { confidence, meanCI, proportionCI } from './confidence';
export type { MeanCIOptions, ProportionCIOptions } from './confidence';

export { effectSize, cohensD, hedgesG } from './effect-size';
export type { EffectSizeOptions } from './effect-size';

export {
  distributions,
  normal,
  normal as norm,
  studentt,
  studentt as t,
  chi2,
  f,
  gamma,
  exponential,
  beta,
  binomial,
  poisson,
} from './distributions';
export type { SampleOptions } from './distributions';

export {
  tests,
  ttestOneSample,
  ttestIndependent,
  ttestPaired,
  proportionOne,
  proportionTwo,
  chiSquareIndependence,
  chiSquareGoodnessOfFit,
  anovaOneWay,
  mannWhitneyU,
  shapiroWilk,
} from './hypothesis';
export type { InferenceOptions, MannWhitneyOptions, TTestOptions } from './hypothesis';

export { regression, ols, glm } from './regression';
export type {
  DesignInput,
  GlmFamily,
  GlmOptions,
  GlmResult,
  OlsResult,
  RegressionOptions,
  RegressionResult,
} from './regression';
export { bootstrap } from './resampling/bootstrap';
export type { BootstrapOptions, BootstrapResult } from './resampling/bootstrap';

export { OnlineStats } from './streaming/online-stats';
export type { OnlineStatsSnapshot } from './streaming/online-stats';
export { OnlineCovariance } from './streaming/online-covariance';
export type { OnlineCovarianceSnapshot } from './streaming/online-covariance';
export type { OnlineStatsOptions } from './streaming/moments';

export {
  erf,
  erfc,
  erfinv,
  erfcinv,
  gammaln,
  gamma as gammaFn,
  gammainc,
  gammaincinv,
  betainc,
  betaincinv,
} from './special';

import { describe } from './descriptive';
import { tests } from './hypothesis';
import { correlation, pearsonr, spearmanr } from './correlation';
import { confidence } from './confidence';
import { effectSize } from './effect-size';
import { distributions, normal, studentt } from './distributions';
import * as scipy from './scipy';
import { regression } from './regression';
import { bootstrap } from './resampling/bootstrap';
import { OnlineStats } from './streaming/online-stats';
import { OnlineCovariance } from './streaming/online-covariance';

/** Namespace-style API mirroring common SciPy usage patterns. */
export const stats = {
  ...scipy,
  describe,
  tests,
  correlation,
  confidence,
  effectSize,
  distributions,
  norm: normal,
  t: studentt,
  pearsonr,
  spearmanr,
  regression,
  bootstrap,
  OnlineStats,
  OnlineCovariance,
};
