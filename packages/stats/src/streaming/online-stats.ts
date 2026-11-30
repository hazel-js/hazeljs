import { NDArray } from '@hazeljs/numeric';
import type { NanPolicy } from '../core/types';
import { ValidationError } from '../errors';
import {
  combineAxis,
  meanDifference,
  point,
  requireMissingAllowed,
  requireSafeCount,
  resolveNanPolicy,
  validateDdof,
} from './moments';
import type { Axis, OnlineStatsOptions } from './moments';

export type OnlineStatsSnapshot = {
  /** Number of finite observations. */
  count: number;
  /** Number of nonfinite observations. */
  missingCount: number;
  mean: number;
  variance: number;
  std: number;
  sem: number;
  min: number;
  max: number;
  range: number;
  ddof: number;
};

type State = {
  count: number;
  missingCount: number;
  axis: Axis;
  min: number;
  max: number;
};

/** One-pass descriptive statistics with fixed memory use. */
export class OnlineStats {
  private readonly nanPolicy: NanPolicy;
  private state: State = emptyState();

  constructor(options: OnlineStatsOptions = {}) {
    this.nanPolicy = resolveNanPolicy(options);
  }

  add(value: number): this {
    if (Number.isFinite(value)) {
      this.combine({ count: 1, missingCount: 0, axis: point(value), min: value, max: value });
    } else {
      requireMissingAllowed(this.nanPolicy);
      const state = this.state;
      requireSafeCount(state.count + state.missingCount + 1);
      state.missingCount++;
    }
    return this;
  }

  /** Add a batch. The accumulator is updated only after the entire input succeeds. */
  addAll(input: Iterable<number> | NDArray): this {
    const batch = new OnlineStats({ nanPolicy: this.nanPolicy });
    if (input instanceof NDArray) {
      for (const value of input.values()) batch.add(Number(value));
    } else {
      for (const value of input) batch.add(value);
    }
    return this.merge(batch);
  }

  /** Combine another accumulator with the same missing-value policy. */
  merge(other: OnlineStats): this {
    if (this.nanPolicy !== other.nanPolicy) {
      throw new ValidationError('Online accumulators must use the same nanPolicy');
    }
    this.combine(other.state);
    return this;
  }

  snapshot(ddof = 1): OnlineStatsSnapshot {
    validateDdof(ddof);
    const { count, missingCount, axis, min, max } = this.state;
    const undefinedStats = count === 0 || (missingCount > 0 && this.nanPolicy === 'propagate');
    const variance = undefinedStats || count <= ddof ? NaN : axis.sumSquares / (count - ddof);
    const std = Math.sqrt(variance);
    return {
      count,
      missingCount,
      mean: undefinedStats ? NaN : axis.origin + axis.offset,
      variance,
      std,
      sem: std / Math.sqrt(count),
      min: undefinedStats ? NaN : min,
      max: undefinedStats ? NaN : max,
      range: undefinedStats ? NaN : max - min,
      ddof,
    };
  }

  reset(): this {
    this.state = emptyState();
    return this;
  }

  private combine(right: State): void {
    const left = this.state;
    const count = left.count + right.count;
    const missingCount = left.missingCount + right.missingCount;
    requireSafeCount(count + missingCount);
    if (!left.count || !right.count) {
      this.state = { ...(left.count ? left : right), missingCount };
      return;
    }
    const ratio = right.count / count;
    const axis = combineAxis(
      left.axis,
      right.axis,
      meanDifference(left.axis, right.axis),
      ratio,
      left.count * ratio
    );
    this.state = {
      count,
      missingCount,
      axis,
      min: Math.min(left.min, right.min),
      max: Math.max(left.max, right.max),
    };
  }
}

function emptyState(): State {
  return { count: 0, missingCount: 0, axis: point(0), min: Infinity, max: -Infinity };
}
