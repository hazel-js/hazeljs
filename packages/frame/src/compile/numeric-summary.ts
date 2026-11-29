import type { QueryPlan } from '../plan';
import { FrameQueryError } from '../schema';
import type { RowOf, SchemaMap } from '../schema';
import { compilePlan, quoteIdent } from './duckdb-sql';
import type { CompiledQuery } from './duckdb-sql';

const resultSchema = {
  rowCount: 'bigint',
  count: 'bigint',
  mean: 'number',
  min: 'number',
  max: 'number',
  q1: 'number',
  median: 'number',
  q3: 'number',
  mad: 'number',
  sumSquares: 'number',
  m3: 'number',
  m4: 'number',
} as const satisfies SchemaMap;

/** Counts, the sum of squared deviations, and descriptive aggregates for one number column. */
export type NumericColumnSummary = RowOf<typeof resultSchema> & { rowCount: bigint; count: bigint };

export function compileNumericSummary(
  plan: QueryPlan,
  sourceSql: string,
  column: string
): CompiledQuery {
  const compiled = compilePlan(plan, sourceSql);
  if (compiled.resultSchema[column] !== 'number') {
    throw new FrameQueryError(`Summary requires a number column; "${column}" is not one.`);
  }
  // Compute the moments around the mean so they don't depend on subtracting raw powers.
  const sql = `
    WITH projected AS (
      SELECT CAST(${quoteIdent(column)} AS DOUBLE) AS x FROM (${compiled.sql}) AS input
    ),
    finite AS (
      SELECT CASE WHEN isfinite(x) THEN x END AS x FROM projected
    ),
    centered AS (
      SELECT x, avg(x) OVER () AS mean FROM finite
    ),
    summary AS (
      SELECT count(*) AS "rowCount", count(x) AS count, max(mean) AS mean,
        min(x) AS min, max(x) AS max,
        quantile_cont(x, [0.25, 0.5, 0.75]) AS quartiles, mad(x) AS mad,
        sum(pow(x - mean, 2)) AS "sumSquares", avg(pow(x - mean, 3)) AS m3,
        avg(pow(x - mean, 4)) AS m4
      FROM centered
    )
    SELECT "rowCount", count, mean, min, max, quartiles[1] AS q1,
      quartiles[2] AS median, quartiles[3] AS q3, mad, "sumSquares", m3, m4
    FROM summary
  `.trim();
  return { sql, params: compiled.params, resultSchema };
}
