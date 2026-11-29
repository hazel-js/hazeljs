import {
  ttestOneSample,
  ttestIndependent,
  ttestPaired,
  proportionOne,
  proportionTwo,
  chiSquareIndependence,
  chiSquareGoodnessOfFit,
} from './index';
import { cohensD, hedgesG } from '../effect-size';
import { normal } from '../distributions/normal';

describe('hypothesis tests', () => {
  test('one-sample t against known mean', () => {
    const res = ttestOneSample([1, 2, 3, 4, 5], { mu: 3 });
    expect(Math.abs(res.statistic)).toBeLessThan(1e-10);
    expect(res.pValue).toBeCloseTo(1, 5);
    expect(res.rejectNull).toBe(false);
  });

  test('Welch is default for independent', () => {
    const res = ttestIndependent([1, 2, 3], [10, 11, 12, 13]);
    expect(res.metadata.equalVariance).toBe(false);
    expect(res.warnings.some((w) => /Welch/i.test(w))).toBe(true);
    expect(res.pValue).toBeLessThan(0.05);
  });

  test('equalVariance Student t', () => {
    const res = ttestIndependent([1, 2, 3], [1.1, 2.1, 3.1], { equalVariance: true });
    expect(res.metadata.equalVariance).toBe(true);
    expect(res.degreesOfFreedom).toBe(4);
  });

  test('paired t-test', () => {
    const res = ttestPaired([1, 2, 3, 4], [1.5, 2.5, 3.5, 4.5]);
    expect(res.statistic).toBeLessThan(0);
    expect(res.metadata.paired).toBe(true);
  });

  test('zero-variance t-tests use the correct one-sided tail', () => {
    expect(ttestOneSample([1, 1, 1], { mu: 2, alternative: 'greater' }).pValue).toBe(1);
    expect(ttestOneSample([1, 1, 1], { mu: 2, alternative: 'less' }).pValue).toBe(0);
    expect(ttestIndependent([1, 1], [2, 2], { alternative: 'less' }).pValue).toBe(0);
    expect(ttestIndependent([1, 1], [1, 1]).pValue).toBeNaN();
  });

  test('t-tests do not reject the null on propagated nonfinite input', () => {
    const options = { nanPolicy: 'propagate' } as const;
    for (const result of [
      ttestOneSample([NaN, 1], options),
      ttestPaired([1, 1], [1, Infinity], options),
      ttestIndependent([NaN, NaN], [1, 2], options),
    ]) {
      expect(result.pValue).toBeNaN();
      expect(result.rejectNull).toBe(false);
    }
  });

  test('proportion one/two', () => {
    const one = proportionOne(55, 100, 0.5);
    expect(one.statistic).toBeGreaterThan(0);
    const two = proportionTwo(40, 100, 50, 100);
    expect(two.sampleSize).toEqual([100, 100]);
  });

  test('chi-square independence', () => {
    const res = chiSquareIndependence([
      [10, 20],
      [20, 10],
    ]);
    expect(res.statistic).toBeGreaterThan(0);
    expect(res.degreesOfFreedom).toBe(1);
    expect(res.pValue).toBeLessThan(0.05);
  });

  test('chi-square GOF', () => {
    const res = chiSquareGoodnessOfFit([10, 10, 10], [10, 10, 10]);
    expect(res.statistic).toBeCloseTo(0, 10);
    expect(res.pValue).toBeCloseTo(1, 5);
  });

  test('effect sizes', () => {
    const d = cohensD([1, 2, 3], [4, 5, 6]);
    const g = hedgesG([1, 2, 3], [4, 5, 6]);
    expect(d).toBeLessThan(0);
    expect(Math.abs(g)).toBeLessThanOrEqual(Math.abs(d) + 1e-12);
  });

  test('Type I smoke under null (Welch, loose)', () => {
    const alpha = 0.05;
    const nSim = 80;
    let rejects = 0;
    for (let i = 0; i < nSim; i++) {
      const a = Array.from(normal.sample(0, 1, { size: 60, seed: 1000 + i }));
      const b = Array.from(normal.sample(0, 1, { size: 60, seed: 2000 + i }));
      if (ttestIndependent(a, b, { alpha }).rejectNull) rejects++;
    }
    const rate = rejects / nSim;
    // Loose band around 5% for small Monte Carlo
    expect(rate).toBeGreaterThan(0);
    expect(rate).toBeLessThan(0.2);
  });
});
