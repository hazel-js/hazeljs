import type { NanPolicy } from '../core/types';
import { NumericalError, ValidationError } from '../errors';

export type OnlineStatsOptions = { nanPolicy?: NanPolicy };

export type Axis = {
  origin: number;
  offset: number;
  sumSquares: number;
};

export function point(value: number): Axis {
  return { origin: value, offset: 0, sumSquares: 0 };
}

/** Difference of means, keeping the small deviations from the two origins separate. */
export function meanDifference(left: Axis, right: Axis): number {
  return right.origin - left.origin + (right.offset - left.offset);
}

/** Pairwise central moment update (Pébay, SAND2008-6212). */
export function combineAxis(
  left: Axis,
  right: Axis,
  delta: number,
  ratio: number,
  weight: number
): Axis {
  const offset = left.offset + delta * ratio;
  const sumSquares = left.sumSquares + right.sumSquares + delta * weight * delta;
  if (!Number.isFinite(left.origin + offset) || !Number.isFinite(sumSquares)) {
    throw new NumericalError('Online moments exceed the numeric range');
  }
  return { origin: left.origin, offset, sumSquares };
}

export function resolveNanPolicy(options: OnlineStatsOptions): NanPolicy {
  const policy = options.nanPolicy ?? 'omit';
  if (policy !== 'omit' && policy !== 'propagate' && policy !== 'raise') {
    throw new ValidationError('Unknown nanPolicy');
  }
  return policy;
}

export function requireMissingAllowed(policy: NanPolicy): void {
  if (policy === 'raise') {
    throw new ValidationError('NaN/Inf values present and nanPolicy is "raise"');
  }
}

export function requireSafeCount(total: number): void {
  if (!Number.isSafeInteger(total)) {
    throw new NumericalError('Online observation count exceeds the safe integer range');
  }
}

export function validateDdof(ddof: number): void {
  if (!Number.isSafeInteger(ddof) || ddof < 0) {
    throw new ValidationError('ddof must be a nonnegative safe integer');
  }
}
