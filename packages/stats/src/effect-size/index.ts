import type { ArrayInput, NanPolicy } from '../core/types';
import { applyNanPolicy, requireMinLength, toFloat64Array } from '../core/observations';
import { meanAndVariance } from '../descriptive';

export type EffectSizeOptions = {
  nanPolicy?: NanPolicy;
};

function independentEffectSizes(
  xIn: ArrayInput,
  yIn: ArrayInput,
  nanPolicy: NanPolicy
): { d: number; g: number } {
  const { values: x } = applyNanPolicy(toFloat64Array(xIn), nanPolicy);
  const { values: y } = applyNanPolicy(toFloat64Array(yIn), nanPolicy);
  requireMinLength(x, 2, 'cohen d x');
  requireMinLength(y, 2, 'cohen d y');
  const xSummary = meanAndVariance(x);
  const ySummary = meanAndVariance(y);
  const df = x.length + y.length - 2;
  const pooledVariance =
    ((x.length - 1) * xSummary.variance + (y.length - 1) * ySummary.variance) / df;
  return effectSizesFromPooledVariance(xSummary.mean - ySummary.mean, pooledVariance, df);
}

export function effectSizesFromPooledVariance(
  difference: number,
  pooledVariance: number,
  df: number
): { d: number; g: number } {
  const pooled = Math.sqrt(pooledVariance);
  const d = pooled === 0 ? 0 : difference / pooled;
  const correction = df > 1 ? 1 - 3 / (4 * df - 1) : 1;
  return { d, g: correction * d };
}

/** Cohen's d for two independent samples (pooled SD). */
export function cohensD(xIn: ArrayInput, yIn: ArrayInput, opts: EffectSizeOptions = {}): number {
  return independentEffectSizes(xIn, yIn, opts.nanPolicy ?? 'omit').d;
}

/** Hedges' g: bias-corrected Cohen's d. */
export function hedgesG(xIn: ArrayInput, yIn: ArrayInput, opts: EffectSizeOptions = {}): number {
  return independentEffectSizes(xIn, yIn, opts.nanPolicy ?? 'omit').g;
}

export const effectSize = {
  cohensD,
  hedgesG,
};
