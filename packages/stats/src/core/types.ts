import type { NDArray } from '@hazeljs/numeric';

/** Accepted observation containers. */
export type ArrayInput = number[] | Float64Array | Float32Array | NDArray;

export type NanPolicy = 'omit' | 'propagate' | 'raise';

export type Alternative = 'two-sided' | 'less' | 'greater';

export type StatsOptions = {
  nanPolicy?: NanPolicy;
  ddof?: number;
  alpha?: number;
  alternative?: Alternative;
  equalVariance?: boolean;
};

export type ConfidenceInterval = {
  low: number;
  high: number;
  level: number;
};

export type EffectSizeResult = {
  name: string;
  value: number;
};

export type StatisticalTestResult = {
  statistic: number;
  pValue: number;
  alternative: Alternative;
  significanceLevel: number;
  rejectNull: boolean;
  sampleSize: number | [number, number];
  degreesOfFreedom?: number;
  confidenceInterval?: ConfidenceInterval;
  effectSize?: EffectSizeResult;
  assumptions: string[];
  warnings: string[];
  metadata: Record<string, unknown>;
};

export type DescribeResult = {
  count: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  range: number;
  variance: number;
  std: number;
  q1: number;
  q3: number;
  iqr: number;
  sem: number;
  skewness: number;
  kurtosis: number;
  mad: number;
  ddof: number;
};
