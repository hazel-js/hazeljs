/**
 * simple-data-analysis worker — one test per fresh process.
 *
 * Scored metric (queryMs): high-res clock around read + query + result rows only.
 * Library import + SimpleDB/DuckDB init happen before the clock (warm reuse model).
 *
 *   node dist/sda_worker.js <parquet> <test_name>
 */

import { SimpleDB } from '@nshiab/simple-data-analysis';

const TESTS: Record<
  string,
  (db: SimpleDB, parquet: string) => Promise<Record<string, string | number>[]>
> = {
  top5_stores: async (sdb, parquet) => {
    const table = sdb.newTable('sales');
    await table.loadData(parquet);
    table.filter(`status = 'completed' AND currency = 'SEK'`);
    table.summarize({ columns: 'amountOre', by: 'storeId', stats: 'sum' });
    table.sort({ sum: 'desc', storeId: 'asc' });
    table.selectRows(5);
    const rows = await table.getData();
    return rows.map((r) => ({ storeId: String(r.storeId), gross: Number(r.sum) }));
  },

  currency_totals: async (sdb, parquet) => {
    const table = sdb.newTable('sales');
    await table.loadData(parquet);
    table.filter(`status = 'completed'`);
    table.summarize({ columns: 'amountOre', by: 'currency', stats: 'sum' });
    table.sort({ sum: 'desc', currency: 'asc' });
    const rows = await table.getData();
    return rows.map((r) => ({ currency: String(r.currency), gross: Number(r.sum) }));
  },

  status_counts: async (sdb, parquet) => {
    const table = sdb.newTable('sales');
    await table.loadData(parquet);
    table.summarize({ columns: 'storeId', by: 'status', stats: 'count' });
    table.sort({ status: 'asc' });
    const rows = await table.getData();
    return rows.map((r) => ({ status: String(r.status), n: Number(r.count) }));
  },

  pending_count: async (sdb, parquet) => {
    const table = sdb.newTable('sales');
    await table.loadData(parquet);
    const count = await table.getRowCount({ conditions: `status = 'pending'` });
    return [{ count: Number(count) }];
  },

  high_value_filter: async (sdb, parquet) => {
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

async function main(): Promise<void> {
  const parquet = process.argv[2];
  const name = process.argv[3];
  const fn = TESTS[name];
  if (!parquet || !Object.hasOwn(TESTS, name)) {
    process.stdout.write(JSON.stringify({ error: `unknown test ${name}` }));
    process.exit(2);
  }

  // Warm DuckDB via SimpleDB (not scored) — mirrors a process that already served traffic.
  const sdb = new SimpleDB();

  const t0 = process.hrtime.bigint();
  const rows = await fn(sdb, parquet);
  const queryMs = Number(process.hrtime.bigint() - t0) / 1e6;
  process.stdout.write(JSON.stringify({ name, queryMs, rows }));
}

main().catch((err) => {
  process.stderr.write(String(err));
  process.exit(1);
});
