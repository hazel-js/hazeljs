import type { NanPolicy } from '../core/types';
import { NumericalError, ValidationError } from '../errors';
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

export type OnlineCovarianceSnapshot = {
  /** Number of pairs with two finite coordinates. */
  count: number;
  /** Number of pairs with at least one nonfinite coordinate. */
  missingCount: number;
  meanX: number;
  meanY: number;
  varianceX: number;
  varianceY: number;
  covariance: number;
  correlation: number;
  ddof: number;
};

type State = {
  count: number;
  missingCount: number;
  x: Axis;
  y: Axis;
  coMoment: number;
};

/** One-pass covariance and Pearson correlation for aligned observation pairs. */
export class OnlineCovariance {
  private readonly nanPolicy: NanPolicy;
  private state: State = emptyState();

  constructor(options: OnlineStatsOptions = {}) {
    this.nanPolicy = resolveNanPolicy(options);
  }

  add(x: number, y: number): this {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      this.combine({ count: 1, missingCount: 0, x: point(x), y: point(y), coMoment: 0 });
    } else {
      requireMissingAllowed(this.nanPolicy);
      const state = this.state;
      requireSafeCount(state.count + state.missingCount + 1);
      state.missingCount++;
    }
    return this;
  }

  /** Add a batch. The accumulator is updated only after the entire input succeeds. */
  addAll(input: Iterable<readonly [number, number]>): this {
    const batch = new OnlineCovariance({ nanPolicy: this.nanPolicy });
    for (const [x, y] of input) batch.add(x, y);
    return this.merge(batch);
  }

  /** Combine another accumulator with the same missing-value policy. */
  merge(other: OnlineCovariance): this {
    if (this.nanPolicy !== other.nanPolicy) {
      throw new ValidationError('Online accumulators must use the same nanPolicy');
    }
    this.combine(other.state);
    return this;
  }

  snapshot(ddof = 1): OnlineCovarianceSnapshot {
    validateDdof(ddof);
    const { count, missingCount, x, y, coMoment } = this.state;
    const undefinedStats = count === 0 || (missingCount > 0 && this.nanPolicy === 'propagate');
    const divisor = undefinedStats || count <= ddof ? NaN : count - ddof;
    const sx = Math.sqrt(x.sumSquares);
    const sy = Math.sqrt(y.sumSquares);
    const correlation =
      undefinedStats || sx === 0 || sy === 0
        ? NaN
        : Math.max(-1, Math.min(1, coMoment / Math.min(sx, sy) / Math.max(sx, sy)));
    return {
      count,
      missingCount,
      meanX: undefinedStats ? NaN : x.origin + x.offset,
      meanY: undefinedStats ? NaN : y.origin + y.offset,
      varianceX: x.sumSquares / divisor,
      varianceY: y.sumSquares / divisor,
      covariance: coMoment / divisor,
      correlation,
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
    const weight = left.count * ratio;
    const dx = meanDifference(left.x, right.x);
    const dy = meanDifference(left.y, right.y);
    const x = combineAxis(left.x, right.x, dx, ratio, weight);
    const y = combineAxis(left.y, right.y, dy, ratio, weight);
    const coMoment = left.coMoment + right.coMoment + dx * weight * dy;
    if (!Number.isFinite(coMoment))
      throw new NumericalError('Online covariance exceeds the numeric range');
    this.state = { count, missingCount, x, y, coMoment };
  }
}

function emptyState(): State {
  return { count: 0, missingCount: 0, x: point(0), y: point(0), coMoment: 0 };
}
