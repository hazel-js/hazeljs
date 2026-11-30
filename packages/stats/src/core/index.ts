export type {
  ArrayInput,
  NanPolicy,
  Alternative,
  StatsOptions,
  ConfidenceInterval,
  EffectSizeResult,
  StatisticalTestResult,
  DescribeResult,
} from './types';
export { toFloat64Array, applyNanPolicy, requireMinLength } from './observations';
export { makeTestResult, twoTailedFromOne } from './result';
