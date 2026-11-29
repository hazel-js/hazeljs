import type {
  Alternative,
  StatisticalTestResult,
  ConfidenceInterval,
  EffectSizeResult,
} from './types';

export function makeTestResult(opts: {
  statistic: number;
  /** Undefined when the test result is intentionally indeterminate. */
  pValue: number | undefined;
  alternative?: Alternative;
  alpha?: number;
  sampleSize: number | [number, number];
  degreesOfFreedom?: number;
  confidenceInterval?: ConfidenceInterval;
  effectSize?: EffectSizeResult;
  assumptions?: string[];
  warnings?: string[];
  metadata?: Record<string, unknown>;
}): StatisticalTestResult {
  const alternative = opts.alternative ?? 'two-sided';
  const significanceLevel = opts.alpha ?? 0.05;
  const pValue = opts.pValue === undefined ? NaN : clamp01(opts.pValue);
  return {
    statistic: opts.statistic,
    pValue,
    alternative,
    significanceLevel,
    rejectNull: pValue < significanceLevel,
    sampleSize: opts.sampleSize,
    degreesOfFreedom: opts.degreesOfFreedom,
    confidenceInterval: opts.confidenceInterval,
    effectSize: opts.effectSize,
    assumptions: opts.assumptions ?? [],
    warnings: opts.warnings ?? [],
    metadata: opts.metadata ?? {},
  };
}

function clamp01(p: number): number {
  if (!Number.isFinite(p)) return NaN;
  if (p < 0) return 0;
  if (p > 1) return 1;
  return p;
}

export function twoTailedFromOne(cdf: number): number {
  return 2 * Math.min(cdf, 1 - cdf);
}
