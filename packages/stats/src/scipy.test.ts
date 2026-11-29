import { array } from '@hazeljs/numeric';
import { stats, tests, ValidationError } from './index';

test('SciPy t-test names use pooled variance by default and allow Welch explicitly', () => {
  const a = [1, 2, 3];
  const b = [2, 4, 8, 10];
  expect(stats.ttest_ind(a, b)).toEqual(tests.ttestIndependent(a, b, { equalVariance: true }));
  expect(stats.ttest_ind(a, b, { equalVariance: false })).toEqual(tests.ttestIndependent(a, b));
  expect(stats.ttest_1samp(a, 2)).toEqual(tests.ttestOneSample(a, { mu: 2 }));
  expect(stats.ttest_rel(a, [0, 0, 1])).toEqual(tests.ttestPaired(a, [0, 0, 1]));
  expect(stats.ttest_ind([1, NaN, 2], b).pValue).toBeNaN();
});

test('reuses the existing inference routines with explicit SciPy defaults', () => {
  const a = [1, 2, 3, 4];
  const b = [2, 4, 8, 10];
  expect(stats.f_oneway(a, b)).toEqual(tests.anovaOneWay([a, b]));
  expect(stats.mannwhitneyu(a, b)).toEqual(tests.mannWhitneyU(a, b));
  expect(stats.shapiro(a)).toEqual(tests.shapiroWilk(a));
  const table = [
    [10, 20],
    [20, 10],
  ];
  expect(stats.chi2_contingency(table)).toEqual(
    tests.chiSquareIndependence(table, { correction: true })
  );
  expect(stats.norm.cdf(0)).toBeCloseTo(0.5);
});

test('rankdata supports tie methods and keeps omitted values in position', () => {
  const values = [3, 1, 1, 2];
  expect([...stats.rankdata(values)]).toEqual([4, 1.5, 1.5, 3]);
  expect([...stats.rankdata(values, { method: 'min' })]).toEqual([4, 1, 1, 3]);
  expect([...stats.rankdata(values, { method: 'max' })]).toEqual([4, 2, 2, 3]);
  expect([...stats.rankdata(values, { method: 'dense' })]).toEqual([3, 1, 1, 2]);
  expect([...stats.rankdata(values, { method: 'ordinal' })]).toEqual([4, 1, 2, 3]);
  expect([...stats.rankdata([2, NaN, 1], { nanPolicy: 'omit' })]).toEqual([2, NaN, 1]);
  expect([...stats.rankdata([1, NaN])]).toEqual([NaN, NaN]);
});

test('standardizes observations and computes standard and robust dispersion', () => {
  expect([...stats.zscore(array([1, 2, NaN, 3]), { ddof: 1, nanPolicy: 'omit' })]).toEqual([
    -1,
    0,
    NaN,
    1,
  ]);
  expect([...stats.zscore([2, 2])]).toEqual([NaN, NaN]);
  expect(stats.sem([1, 2, 3])).toBeCloseTo(1 / Math.sqrt(3));
  expect(stats.iqr([1, 2, 3, 4])).toBe(1.5);
  expect(stats.iqr([1, 2, 3, 4], { range: [100, 0] })).toBe(3);
  expect(stats.median_abs_deviation([1, 1, 2, 3, 9])).toBe(1);
  expect(stats.medianAbsDeviation([1, 1, 2, 3, 9], { scale: 'normal' })).toBeCloseTo(1.4826);
  expect(stats.sem([1, Infinity])).toBeNaN();
  expect(() => stats.zscore([1, 2], { ddof: -1 })).toThrow(ValidationError);
});
