import { pearsonr, spearmanr } from './index';
import { meanCI } from '../confidence';

describe('correlation + CI', () => {
  test('perfect pearson', () => {
    const r = pearsonr([1, 2, 3, 4], [2, 4, 6, 8]);
    expect(r.statistic).toBeCloseTo(1, 10);
    expect(r.pValue).toBe(0);
    expect(r.rejectNull).toBe(true);
  });

  test('perfect negative Pearson uses the chosen tail', () => {
    const x = [1, 2, 3];
    const y = [3, 2, 1];
    expect(pearsonr(x, y, { alternative: 'less' }).pValue).toBe(0);
    expect(pearsonr(x, y, { alternative: 'greater' }).pValue).toBe(1);
  });

  test('constant or propagated inputs produce indeterminate inference', () => {
    expect(
      pearsonr(
        Array(12).fill(0.1),
        Array.from({ length: 12 }, (_, i) => i)
      ).pValue
    ).toBeNaN();
    const options = { nanPolicy: 'propagate' } as const;
    for (const test of [pearsonr, spearmanr]) {
      const result = test([1, NaN, 3], [3, 2, 1], options);
      expect(result.statistic).toBeNaN();
      expect(result.pValue).toBeNaN();
      expect(result.rejectNull).toBe(false);
    }
  });

  test('spearman monotone', () => {
    const r = spearmanr([1, 2, 3, 4], [1, 4, 9, 16]);
    expect(r.statistic).toBeCloseTo(1, 10);
  });

  test('mean CI contains mean', () => {
    const x = [1, 2, 3, 4, 5];
    const ci = meanCI(x);
    expect(ci.low).toBeLessThan(3);
    expect(ci.high).toBeGreaterThan(3);
    expect(ci.level).toBe(0.95);
  });
});
