import * as fs from 'fs';
import * as path from 'path';
import {
  erf,
  normal,
  studentt,
  chi2,
  describe as describeStats,
  ttestIndependent,
  pearsonr,
  proportionCI,
} from './index';

const fixtures = JSON.parse(
  fs.readFileSync(path.join(__dirname, '__fixtures__', 'scipy_reference.json'), 'utf8')
) as {
  erf: { x: number; y: number }[];
  normal: {
    cdf: { x: number; loc: number; scale: number; y: number }[];
    ppf: { p: number; loc: number; scale: number; y: number }[];
  };
  studentt: { cdf: { x: number; df: number; y: number }[] };
  chi2: { cdf: { x: number; df: number; y: number }[] };
  ttest_ind_welch: { a: number[]; b: number[]; statistic: number; pvalue: number };
  pearson: { x: number[]; y: number[]; r: number; pvalue: number };
  describe: {
    x: number[];
    mean: number;
    variance_ddof1: number;
    std_ddof1: number;
    median: number;
  };
  proportion_wilson: {
    successes: number;
    n: number;
    level: number;
    low: number;
    high: number;
  };
};

const rtol = 1e-4;
const atol = 1e-6;

function close(a: number, b: number, rt = rtol, at = atol): boolean {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return a === b;
  return Math.abs(a - b) <= at + rt * Math.abs(b);
}

describe('SciPy reference fixtures', () => {
  test('erf', () => {
    for (const row of fixtures.erf) {
      expect(close(erf(row.x), row.y, 1e-5, 1e-6)).toBe(true);
    }
  });

  test('normal cdf/ppf', () => {
    for (const row of fixtures.normal.cdf) {
      expect(close(normal.cdf(row.x, row.loc, row.scale), row.y, 1e-5, 1e-6)).toBe(true);
    }
    for (const row of fixtures.normal.ppf) {
      expect(close(normal.ppf(row.p, row.loc, row.scale), row.y, 1e-4, 1e-5)).toBe(true);
    }
  });

  test('student-t cdf', () => {
    for (const row of fixtures.studentt.cdf) {
      expect(close(studentt.cdf(row.x, row.df), row.y, 2e-3, 1e-3)).toBe(true);
    }
  });

  test('chi2 cdf', () => {
    for (const row of fixtures.chi2.cdf) {
      expect(close(chi2.cdf(row.x, row.df), row.y, 2e-3, 1e-3)).toBe(true);
    }
  });

  test('Welch t-test', () => {
    const f = fixtures.ttest_ind_welch;
    const res = ttestIndependent(f.a, f.b);
    expect(close(res.statistic, f.statistic, 1e-4, 1e-6)).toBe(true);
    expect(close(res.pValue, f.pvalue, 5e-3, 1e-4)).toBe(true);
  });

  test('pearson', () => {
    const f = fixtures.pearson;
    const res = pearsonr(f.x, f.y);
    expect(close(res.statistic, f.r, 1e-10, 1e-12)).toBe(true);
    expect(close(res.pValue, f.pvalue, 1e-10, 1e-12)).toBe(true);
  });

  test('describe', () => {
    const f = fixtures.describe;
    const d = describeStats(f.x, { ddof: 1 });
    expect(d.mean).toBeCloseTo(f.mean, 10);
    expect(d.variance).toBeCloseTo(f.variance_ddof1, 10);
    expect(d.std).toBeCloseTo(f.std_ddof1, 10);
    expect(d.median).toBeCloseTo(f.median, 10);
  });

  test('Wilson proportion CI', () => {
    const f = fixtures.proportion_wilson;
    const ci = proportionCI(f.successes, f.n, { level: f.level });
    expect(close(ci.low, f.low, 5e-3, 1e-3)).toBe(true);
    expect(close(ci.high, f.high, 5e-3, 1e-3)).toBe(true);
  });
});
