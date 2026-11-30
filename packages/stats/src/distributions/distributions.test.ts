import { normal, studentt, chi2, f, gamma, beta, binomial, poisson, exponential } from './index';

describe('distributions', () => {
  test('normal pdf integrates roughly to 1 via cdf', () => {
    expect(normal.cdf(10)).toBeCloseTo(1, 5);
    expect(normal.cdf(-10)).toBeCloseTo(0, 5);
    expect(normal.pdf(0)).toBeCloseTo(1 / Math.sqrt(2 * Math.PI), 6);
  });

  test('normal ppf/cdf roundtrip', () => {
    for (const p of [0.1, 0.5, 0.9]) {
      const x = normal.ppf(p);
      expect(normal.cdf(x)).toBeCloseTo(p, 5);
    }
  });

  test('student-t symmetric', () => {
    expect(studentt.cdf(0, 5)).toBeCloseTo(0.5, 6);
    expect(studentt.pdf(0, 5)).toBeGreaterThan(0);
  });

  test('chi2 / F / gamma / beta', () => {
    expect(chi2.cdf(0, 3)).toBe(0);
    expect(chi2.mean(4)).toBe(4);
    expect(f.cdf(1, 5, 10)).toBeGreaterThan(0.4);
    expect(gamma.mean(2, 2)).toBe(4);
    expect(beta.mean(2, 2)).toBe(0.5);
    expect(exponential.mean(2)).toBe(2);
  });

  test('binomial / poisson', () => {
    expect(binomial.pmf(0, 5, 0.5)).toBeCloseTo(1 / 32, 8);
    expect(binomial.cdf(5, 5, 0.5)).toBeCloseTo(1, 8);
    expect(poisson.mean(3)).toBe(3);
    expect(poisson.cdf(-1, 3)).toBe(0);
  });

  test('sample with seed is finite', () => {
    const s = normal.sample(0, 1, { size: 20, seed: 42 });
    expect(s.length).toBe(20);
    expect(Array.from(s).every(Number.isFinite)).toBe(true);
  });
});
