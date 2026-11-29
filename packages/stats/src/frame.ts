import type { ExecuteOptions, FrameQuery, NumberColumnNames, SchemaMap } from '@hazeljs/frame';
import type { DescribeResult } from './core/types';
import { describeFromSummary, describeMissing } from './descriptive';
import type { DescribeOptions } from './descriptive';
import { ValidationError } from './errors';

export type FrameDescribeOptions = DescribeOptions & {
  execute?: Omit<ExecuteOptions, 'maxRows'>;
};

/** Collect numeric columns with one shared row order. Frame nulls become NaN. */
export async function collectFrameColumns<
  S extends SchemaMap,
  K extends NumberColumnNames<S> & keyof S & string,
>(
  query: FrameQuery<S>,
  columns: readonly K[],
  options?: ExecuteOptions
): Promise<Record<K, Float64Array>> {
  const selected = [...new Set(columns)];
  const schema = query.currentSchema();
  for (const column of selected) {
    if (schema[column] !== 'number') {
      throw new ValidationError(`Expected a number column; "${column}" is not one`);
    }
  }
  const rows = selected.length === 0 ? [] : await query.select(...selected).toRows(options);
  return Object.fromEntries(
    selected.map((column) => [
      column,
      Float64Array.from(rows, (row) => {
        const value = row[column];
        return typeof value === 'number' ? value : NaN;
      }),
    ])
  ) as Record<K, Float64Array>;
}

/** Compute describe() through DuckDB, transferring one aggregate row to JavaScript. */
export async function describeFrame<S extends SchemaMap>(
  query: FrameQuery<S>,
  column: NumberColumnNames<S>,
  opts: FrameDescribeOptions = {}
): Promise<DescribeResult> {
  const { nanPolicy = 'omit', ddof = 1, execute } = opts;
  if (query.currentSchema()[column] !== 'number') {
    throw new ValidationError(`Expected a number column; "${column}" is not one`);
  }
  const summary = await query.summarizeNumericColumn(column, execute);
  const count = Number(summary.count);
  const rowCount = Number(summary.rowCount);
  if (!Number.isSafeInteger(rowCount)) {
    throw new ValidationError('Frame row count exceeds the safe integer range');
  }
  if (count !== rowCount) {
    if (nanPolicy === 'raise') {
      throw new ValidationError('Null or nonfinite values present and nanPolicy is "raise"');
    }
    if (nanPolicy === 'propagate') return describeMissing(rowCount, ddof);
  }
  if (count === 0)
    throw new ValidationError('describe requires at least 1 finite observation (got 0)');

  const sumSquares = summary.sumSquares ?? NaN;
  const m2 = sumSquares / count;
  const m3 = summary.m3 ?? NaN;
  const m4 = summary.m4 ?? NaN;
  return describeFromSummary(
    {
      count,
      mean: summary.mean ?? NaN,
      median: summary.median ?? NaN,
      min: summary.min ?? NaN,
      max: summary.max ?? NaN,
      variance: count <= ddof ? NaN : sumSquares / (count - ddof),
      q1: summary.q1 ?? NaN,
      q3: summary.q3 ?? NaN,
      skewness: count < 3 || m2 === 0 ? NaN : m3 / Math.pow(m2, 1.5),
      kurtosis: count < 4 || m2 === 0 ? NaN : m4 / (m2 * m2) - 3,
      mad: summary.mad ?? NaN,
    },
    ddof
  );
}
