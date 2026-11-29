import type { Alternative, StatisticalTestResult } from '../core/types';
import { makeTestResult } from '../core/result';
import { chi2 } from '../distributions/chi2';
import { ValidationError } from '../errors';

export type ChiSquareOptions = {
  alternative?: Alternative;
  alpha?: number;
  /** Yates continuity correction for 2x2. Default false. */
  correction?: boolean;
};

function flatten2d(table: number[][]): { observed: number[]; rows: number; cols: number } {
  const rows = table.length;
  if (rows === 0) throw new ValidationError('empty contingency table');
  const cols = table[0]!.length;
  const observed: number[] = [];
  for (let i = 0; i < rows; i++) {
    if (table[i]!.length !== cols) throw new ValidationError('ragged contingency table');
    for (let j = 0; j < cols; j++) {
      const v = table[i]![j]!;
      if (!(v >= 0) || !Number.isFinite(v))
        throw new ValidationError('counts must be non-negative finite');
      observed.push(v);
    }
  }
  return { observed, rows, cols };
}

export function chiSquareIndependence(
  table: number[][],
  opts: ChiSquareOptions = {}
): StatisticalTestResult {
  const { observed, rows, cols } = flatten2d(table);
  const n = observed.reduce((a, b) => a + b, 0);
  if (n === 0) throw new ValidationError('total count is zero');

  const rowSums = new Array(rows).fill(0);
  const colSums = new Array(cols).fill(0);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const v = observed[i * cols + j]!;
      rowSums[i] += v;
      colSums[j] += v;
    }
  }

  let statistic = 0;
  const expected: number[] = [];
  const useYates = opts.correction === true && rows === 2 && cols === 2;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const e = (rowSums[i]! * colSums[j]!) / n;
      expected.push(e);
      if (e === 0) throw new ValidationError('zero expected frequency');
      let diff = Math.abs(observed[i * cols + j]! - e);
      if (useYates) diff = Math.max(0, diff - 0.5);
      statistic += (diff * diff) / e;
    }
  }

  const df = (rows - 1) * (cols - 1);
  const alternative = opts.alternative ?? 'two-sided';
  // Chi-square GOF/independence is upper-tailed for the usual alternative
  const pValue = alternative === 'less' ? chi2.cdf(statistic, df) : chi2.sf(statistic, df);

  return makeTestResult({
    statistic,
    pValue,
    alternative,
    alpha: opts.alpha,
    sampleSize: n,
    degreesOfFreedom: df,
    assumptions: ['independent observations', 'expected frequencies adequately large'],
    warnings: useYates ? ['Yates continuity correction applied'] : [],
    metadata: { expected, rows, cols },
  });
}

export function chiSquareGoodnessOfFit(
  observed: number[],
  expected?: number[],
  opts: ChiSquareOptions = {}
): StatisticalTestResult {
  if (observed.length === 0) throw new ValidationError('empty observed');
  const n = observed.reduce((a, b) => a + b, 0);
  const exp = expected ?? observed.map(() => n / observed.length);
  if (exp.length !== observed.length)
    throw new ValidationError('observed/expected length mismatch');
  let statistic = 0;
  for (let i = 0; i < observed.length; i++) {
    const e = exp[i]!;
    if (!(e > 0)) throw new ValidationError('expected frequencies must be > 0');
    const o = observed[i]!;
    if (!(o >= 0)) throw new ValidationError('observed counts must be non-negative');
    statistic += ((o - e) * (o - e)) / e;
  }
  const df = observed.length - 1;
  const alternative = opts.alternative ?? 'two-sided';
  const pValue = alternative === 'less' ? chi2.cdf(statistic, df) : chi2.sf(statistic, df);
  return makeTestResult({
    statistic,
    pValue,
    alternative,
    alpha: opts.alpha,
    sampleSize: n,
    degreesOfFreedom: df,
    assumptions: ['independent multinomial counts', 'expected frequencies adequately large'],
    metadata: { expected: exp },
  });
}
