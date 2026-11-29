import { erf, erfcinv, gammaln, gammainc, betainc, betaincinv } from './index';

describe('special functions', () => {
  test('erf known values', () => {
    expect(erf(0)).toBeCloseTo(0, 10);
    expect(erf(1)).toBeCloseTo(0.8427007929, 5);
    expect(erf(-1)).toBeCloseTo(-0.8427007929, 5);
  });

  test('erfcinv roundtrip', () => {
    for (const y of [0.1, 0.5, 1.0, 1.5]) {
      const x = erfcinv(y);
      const back = 1 - erf(x); // erfc
      expect(back).toBeCloseTo(y, 5);
    }
  });

  test('gammaln known', () => {
    expect(gammaln(1)).toBeCloseTo(0, 10);
    expect(gammaln(2)).toBeCloseTo(0, 10);
    expect(gammaln(5)).toBeCloseTo(Math.log(24), 8);
  });

  test('gammainc known', () => {
    expect(gammainc(1, 0)).toBeCloseTo(0, 10);
    // P(1,x) = 1 - e^{-x}
    expect(gammainc(1, 1)).toBeCloseTo(1 - Math.exp(-1), 6);
  });

  test('betainc known', () => {
    expect(betainc(0.5, 1, 1)).toBeCloseTo(0.5, 8);
    expect(betainc(0.5, 2, 2)).toBeCloseTo(0.5, 6);
  });

  test('betaincinv roundtrip', () => {
    const a = 2;
    const b = 3;
    for (const p of [0.1, 0.5, 0.9]) {
      const x = betaincinv(p, a, b);
      expect(betainc(x, a, b)).toBeCloseTo(p, 5);
    }
  });
});
