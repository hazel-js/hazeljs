/**
 * HazelFrame worker — one test per fresh process.
 *
 * Scored metric (queryMs): high-res clock around read + query + result rows only.
 * Library import + DuckDB engine init happen before the clock (warm reuse model).
 *
 *   node dist/hazel_worker.js <parquet> <test_name>
 */

import { count, frame, fromParquet, sum, type SchemaMap } from '@hazeljs/frame';

const SCHEMA = {
  storeId: 'string',
  status: 'string',
  currency: 'string',
  amountOre: 'bigint',
  soldAt: 'timestamp',
} satisfies SchemaMap;

const TESTS: Record<string, (parquet: string) => Promise<Record<string, string | number>[]>> = {
  top5_stores: async (parquet) =>
    (
      await fromParquet(parquet, { schema: SCHEMA })
        .filter('status', 'eq', 'completed')
        .filter('currency', 'eq', 'SEK')
        .groupBy('storeId')
        .aggregate({ gross: sum('amountOre') })
        .sortBy('gross', 'desc')
        .thenBy('storeId', 'asc')
        .limit(5)
        .toRows()
    ).map((r) => ({ storeId: String(r.storeId), gross: Number(r.gross) })),

  currency_totals: async (parquet) =>
    (
      await fromParquet(parquet, { schema: SCHEMA })
        .filter('status', 'eq', 'completed')
        .groupBy('currency')
        .aggregate({ gross: sum('amountOre') })
        .sortBy('gross', 'desc')
        .thenBy('currency', 'asc')
        .toRows()
    ).map((r) => ({ currency: String(r.currency), gross: Number(r.gross) })),

  status_counts: async (parquet) =>
    (
      await fromParquet(parquet, { schema: SCHEMA })
        .groupBy('status')
        .aggregate({ n: count() })
        .sortBy('status', 'asc')
        .toRows()
    ).map((r) => ({ status: String(r.status), n: Number(r.n) })),

  pending_count: async (parquet) =>
    (
      await fromParquet(parquet, { schema: SCHEMA })
        .filter('status', 'eq', 'pending')
        .groupBy('status')
        .aggregate({ count: count() })
        .toRows()
    ).map((r) => ({ count: Number(r.count) })),

  high_value_filter: async (parquet) =>
    (
      await fromParquet(parquet, { schema: SCHEMA })
        .filter('status', 'eq', 'completed')
        .filter('amountOre', 'gte', 40000n)
        .select('storeId', 'amountOre')
        .sortBy('amountOre', 'desc')
        .thenBy('storeId', 'asc')
        .limit(10)
        .toRows()
    ).map((r) => ({ storeId: String(r.storeId), amountOre: Number(r.amountOre) })),
};

async function main(): Promise<void> {
  const parquet = process.argv[2];
  const name = process.argv[3];
  const fn = TESTS[name];
  if (!parquet || !Object.hasOwn(TESTS, name)) {
    process.stdout.write(JSON.stringify({ error: `unknown test ${name}` }));
    process.exit(2);
  }

  // Warm shared DuckDB instance (not scored) — mirrors a process that already served traffic.
  await frame([{ x: 1 }], { x: 'number' }).toRows();

  const t0 = process.hrtime.bigint();
  const rows = await fn(parquet);
  const queryMs = Number(process.hrtime.bigint() - t0) / 1e6;
  process.stdout.write(JSON.stringify({ name, queryMs, rows }));
}

main().catch((err) => {
  process.stderr.write(String(err));
  process.exit(1);
});
