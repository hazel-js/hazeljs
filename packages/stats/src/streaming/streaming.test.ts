import { array } from '@hazeljs/numeric';
import {
  describe as describeStats,
  NumericalError,
  OnlineCovariance,
  OnlineStats,
  ValidationError,
} from '../index';

describe('OnlineStats', () => {
  it.each([0, 1, 3])('matches batch descriptive statistics with ddof=%d', (ddof) => {
    const values = [1, 5, 1, 7, 9, 3, 4, 5];
    const expected = describeStats(values, { ddof });
    const running = new OnlineStats().addAll(values);
    const result = running.snapshot(ddof);
    for (const key of [
      'count',
      'mean',
      'variance',
      'std',
      'sem',
      'min',
      'max',
      'range',
      'ddof',
    ] as const) {
      expect(result[key]).toBeCloseTo(expected[key], 12);
    }
  });

  it('merges partitions with large common offsets without losing their small deviations', () => {
    const origin = 1e15;
    const offsets = [0, 0.125, 0.25, 0.5, 0.875];
    const values = offsets.map((value) => origin + value);
    const accumulator = new OnlineStats().addAll(values.slice(0, 2));
    const other = new OnlineStats().addAll(values.slice(2));
    const prior = other.snapshot();
    const merged = accumulator.merge(other).snapshot();
    expect(merged.mean).toBe(origin + describeStats(offsets).mean);
    expect(merged.variance).toBeCloseTo(0.1203125, 14);
    expect(merged.range).toBe(0.875);
    expect(other.snapshot()).toEqual(prior);
    other.add(origin + 3);
    expect(accumulator.snapshot()).toEqual(merged);
  });

  it('supports generators and noncontiguous Numeric array views', () => {
    function* observations(): Generator<number> {
      yield 1;
      yield 2;
    }
    const view = array([
      [3, 4],
      [5, 6],
    ]).transpose();
    const result = new OnlineStats().addAll(observations()).addAll(view).snapshot();
    expect(result.count).toBe(6);
    expect(result.mean).toBeCloseTo(3.5);
    expect(result.variance).toBeCloseTo(3.5);
  });

  it('tracks missing observations across empty partitions and propagates when requested', () => {
    const omitted = new OnlineStats().addAll([NaN, Infinity]).add(5);
    expect(omitted.snapshot(0)).toMatchObject({ count: 1, missingCount: 2, mean: 5, variance: 0 });
    const options = { nanPolicy: 'propagate' } as const;
    const result = new OnlineStats(options)
      .add(5)
      .merge(new OnlineStats(options).add(-Infinity))
      .snapshot(0);
    expect(result).toMatchObject({ count: 1, missingCount: 1, mean: NaN, variance: NaN, min: NaN });
  });

  it('keeps the previous state when a batch, merge, or addition fails', () => {
    const running = new OnlineStats({ nanPolicy: 'raise' }).add(1);
    const before = running.snapshot();
    expect(() => running.addAll([2, 3, NaN])).toThrow(ValidationError);
    expect(() => running.merge(new OnlineStats().add(9))).toThrow(ValidationError);
    expect(() => running.add(Number.MAX_VALUE)).toThrow(NumericalError);
    expect(running.snapshot()).toEqual(before);
  });

  it('resets missing state and applies the sample degrees-of-freedom rule', () => {
    const running = new OnlineStats().addAll([NaN, 10]).reset();
    expect(running.snapshot()).toMatchObject({ count: 0, missingCount: 0, min: NaN, mean: NaN });
    expect(running.add(7).snapshot()).toMatchObject({ mean: 7, variance: NaN });
    expect(running.snapshot(0).variance).toBe(0);
    expect(() => running.snapshot(0.5)).toThrow(ValidationError);
  });

  it('detects unsafe counts without losing the previous state', () => {
    const running = new OnlineStats().add(2);
    for (let i = 0; i < 52; i++) running.merge(running);
    expect(running.snapshot().count).toBe(2 ** 52);
    expect(() => running.merge(running)).toThrow(NumericalError);
    expect(running.snapshot()).toMatchObject({ count: 2 ** 52, mean: 2, variance: 0 });
  });
});

describe('OnlineCovariance', () => {
  it('matches NumPy covariance and correlation after merging independent batches', () => {
    const pairs = [
      [1, 3],
      [2, -1],
      [5, 4],
      [9, 0],
    ] as const;
    const accumulator = new OnlineCovariance().addAll(pairs.slice(0, 1));
    const result = accumulator.merge(new OnlineCovariance().addAll(pairs.slice(1))).snapshot();
    expect(result.count).toBe(4);
    expect(result.meanX).toBeCloseTo(4.25, 14);
    expect(result.meanY).toBeCloseTo(1.5, 14);
    expect(result.varianceX).toBeCloseTo(155 / 12, 14);
    expect(result.varianceY).toBeCloseTo(17 / 3, 14);
    expect(result.covariance).toBeCloseTo(-1.5, 14);
    expect(result.correlation).toBeCloseTo(-1.5 / Math.sqrt((155 / 12) * (17 / 3)), 14);
    expect(accumulator.snapshot(0).covariance).toBeCloseTo(-1.125, 14);
    expect(accumulator.snapshot(4).correlation).toBe(result.correlation);
  });

  it('omits incomplete pairs and handles a constant axis', () => {
    const result = new OnlineCovariance()
      .addAll([
        [1, 4],
        [2, NaN],
        [NaN, 5],
        [4, 4],
      ])
      .snapshot();
    expect(result).toMatchObject({
      count: 2,
      missingCount: 2,
      meanX: 2.5,
      meanY: 4,
      covariance: 0,
      correlation: NaN,
    });
  });

  it('propagates an incomplete pair across merges and clears it on reset', () => {
    const options = { nanPolicy: 'propagate' } as const;
    const stats = new OnlineCovariance(options)
      .addAll([
        [1, 8],
        [2, 4],
      ])
      .merge(new OnlineCovariance(options).add(NaN, 2));
    expect(stats.snapshot()).toMatchObject({
      count: 2,
      missingCount: 1,
      covariance: NaN,
      correlation: NaN,
    });
    expect(
      stats
        .reset()
        .addAll([
          [1, 8],
          [2, 4],
        ])
        .snapshot().correlation
    ).toBeCloseTo(-1, 14);
  });

  it('rejects an invalid pair batch atomically with the raise policy', () => {
    const running = new OnlineCovariance({ nanPolicy: 'raise' }).add(1, 10);
    expect(() =>
      running.addAll([
        [2, 5],
        [3, Infinity],
      ])
    ).toThrow(ValidationError);
    expect(running.snapshot()).toMatchObject({ count: 1, missingCount: 0, meanY: 10 });
  });
});
