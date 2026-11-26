/**
 * HazelFrame side — one test per process (same model as pandas_bench.py).
 *
 * Timed from process start, before loading @hazeljs/frame:
 *   boot → import → read Parquet → query → print JSON
 *
 *   npx ts-node --transpile-only src/hazel_worker.ts <parquet> <test_name>
 */

const t0 = process.hrtime.bigint();

// Require after the clock starts (ESM import would be hoisted).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { count, fromParquet, sum } = require('@hazeljs/frame') as typeof import('@hazeljs/frame');

const SCHEMA = {
  storeId: 'string' as const,
  status: 'string' as const,
  currency: 'string' as const,
  amountOre: 'bigint' as const,
  soldAt: 'timestamp' as const,
};

type AnyRow = Record<string, string | number>;

const TESTS: Record<string, (parquet: string) => Promise<AnyRow[]>> = {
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

async function main() {
  const parquet = process.argv[2];
  const name = process.argv[3];
  const fn = TESTS[name];
  if (!fn) {
    process.stdout.write(JSON.stringify({ error: `unknown test ${name}` }));
    process.exit(2);
  }

  const rows = await fn(parquet);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  process.stdout.write(JSON.stringify({ name, ms, rows }));
}

main().catch((err) => {
  process.stderr.write(String(err));
  process.exit(1);
});
