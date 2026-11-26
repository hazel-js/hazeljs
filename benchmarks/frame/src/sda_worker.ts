/**
 * simple-data-analysis side — one test per process (same model as hazel_worker).
 *
 * Timed from process start, before loading @nshiab/simple-data-analysis:
 *   boot → import → read Parquet → query → print JSON
 *
 * SDA also runs on DuckDB (duckdb-node-neo), so this is the closest
 * TypeScript peer to HazelFrame.
 *
 *   npx ts-node --transpile-only src/sda_worker.ts <parquet> <test_name>
 */

const t0 = process.hrtime.bigint();

// Require after the clock starts (ESM import would be hoisted).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { SimpleDB } = require('@nshiab/simple-data-analysis') as typeof import('@nshiab/simple-data-analysis');

type AnyRow = Record<string, string | number>;

const TESTS: Record<string, (parquet: string) => Promise<AnyRow[]>> = {
  top5_stores: async (parquet) => {
    const sdb = new SimpleDB();
    const table = sdb.newTable('sales');
    await table.loadData(parquet);
    table.filter(`status = 'completed' AND currency = 'SEK'`);
    table.summarize({ columns: 'amountOre', by: 'storeId', stats: 'sum' });
    table.sort({ sum: 'desc', storeId: 'asc' });
    table.selectRows(5);
    const rows = await table.getData();
    return rows.map((r) => ({ storeId: String(r.storeId), gross: Number(r.sum) }));
  },

  currency_totals: async (parquet) => {
    const sdb = new SimpleDB();
    const table = sdb.newTable('sales');
    await table.loadData(parquet);
    table.filter(`status = 'completed'`);
    table.summarize({ columns: 'amountOre', by: 'currency', stats: 'sum' });
    table.sort({ sum: 'desc', currency: 'asc' });
    const rows = await table.getData();
    return rows.map((r) => ({ currency: String(r.currency), gross: Number(r.sum) }));
  },

  status_counts: async (parquet) => {
    const sdb = new SimpleDB();
    const table = sdb.newTable('sales');
    await table.loadData(parquet);
    table.summarize({ columns: 'storeId', by: 'status', stats: 'count' });
    table.sort({ status: 'asc' });
    const rows = await table.getData();
    return rows.map((r) => ({ status: String(r.status), n: Number(r.count) }));
  },

  pending_count: async (parquet) => {
    const sdb = new SimpleDB();
    const table = sdb.newTable('sales');
    await table.loadData(parquet);
    const count = await table.getRowCount({ conditions: `status = 'pending'` });
    return [{ count: Number(count) }];
  },

  high_value_filter: async (parquet) => {
    const sdb = new SimpleDB();
    const table = sdb.newTable('sales');
    await table.loadData(parquet);
    table.filter(`status = 'completed' AND amountOre >= 40000`);
    table.selectColumns(['storeId', 'amountOre']);
    table.sort({ amountOre: 'desc', storeId: 'asc' });
    table.selectRows(10);
    const rows = await table.getData();
    return rows.map((r) => ({
      storeId: String(r.storeId),
      amountOre: Number(r.amountOre),
    }));
  },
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
