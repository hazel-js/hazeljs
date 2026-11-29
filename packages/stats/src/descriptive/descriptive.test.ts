import {
  describe as desc,
  kurtosis,
  mad,
  mean,
  meanAndVariance,
  quantileSorted,
  skewness,
  variance,
} from './index';
import { applyNanPolicy, toFloat64Array } from '../core';

describe('descriptive', () => {
  test('describe basics', () => {
    const d = desc([1, 2, 3, 4, 5], { ddof: 1 });
    expect(d.count).toBe(5);
    expect(d.mean).toBe(3);
    expect(d.median).toBe(3);
    expect(d.min).toBe(1);
    expect(d.max).toBe(5);
    expect(d.q1).toBe(2);
    expect(d.q3).toBe(4);
    expect(d.iqr).toBe(2);
  });

  test('nanPolicy omit', () => {
    const d = desc([1, NaN, 3], { nanPolicy: 'omit' });
    expect(d.count).toBe(2);
    expect(d.mean).toBe(2);
  });

  test('nanPolicy raise', () => {
    expect(() => desc([1, NaN], { nanPolicy: 'raise' })).toThrow();
  });

  test('variance ddof', () => {
    const x = toFloat64Array([1, 2, 3]);
    expect(variance(x, 0)).toBeCloseTo(2 / 3, 10);
    expect(variance(x, 1)).toBeCloseTo(1, 10);
    expect(mean(x)).toBe(2);
  });

  test('combined mean and variance match separate kernels for an offset sample', () => {
    const values = Float64Array.of(1e12 - 5, 1e12 - 2, 1e12, 1e12 + 7);
    for (const ddof of [0, 1, 3, 4]) {
      expect(meanAndVariance(values, ddof)).toEqual({
        mean: mean(values),
        variance: variance(values, ddof),
      });
    }
  });

  test.each(
    [
      [5, 1, 5, 5, 12, 9],
      [9, 2, 7, 3, 13],
      [-0, -0, 0, 0],
      [Number.MIN_VALUE, Number.MIN_VALUE, Number.MIN_VALUE, Number.MIN_VALUE],
      [-Number.MAX_VALUE, -Number.MAX_VALUE, -Number.MAX_VALUE, Number.MAX_VALUE, Number.MAX_VALUE],
    ].map((input) => ({ input }))
  )('describe matches independently sorted deviations for $input', ({ input }) => {
    const values = Float64Array.from(input);
    const median = quantileSorted(values.slice().sort(), 0.5);
    const expectedMad = quantileSorted(values.map((value) => Math.abs(value - median)).sort(), 0.5);
    const summary = desc(values);
    expect(summary.mad).toBe(expectedMad);
    expect(mad(values)).toBe(expectedMad);
    expect(summary.variance).toBe(variance(values));
    for (const [actual, expected] of [
      [summary.skewness, skewness(values)],
      [summary.kurtosis, kurtosis(values)],
    ]) {
      if (Number.isNaN(expected)) expect(actual).toBeNaN();
      else expect(actual).toBeCloseTo(expected, 12);
    }
    expect(values).toEqual(Float64Array.from(input));
  });

  test('applyNanPolicy', () => {
    const { values, omitted } = applyNanPolicy(new Float64Array([1, NaN, 2]), 'omit');
    expect(values.length).toBe(2);
    expect(omitted).toBe(1);
  });
});
