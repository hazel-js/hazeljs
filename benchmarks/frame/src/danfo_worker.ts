/**
 * danfo.js side — one test per process (same model as hazel_worker / pandas).
 *
 * Timed from process start, before loading danfojs-node:
 *   boot → import → read CSV → query → print JSON
 *
 * danfojs-node has no Parquet reader; we use the twin CSV (same rows as the
 * Parquet file HazelFrame / pandas read).
 *
 *   npx ts-node --transpile-only src/danfo_worker.ts <csv> <test_name>
 */

const t0 = process.hrtime.bigint();

// Require after the clock starts (ESM import would be hoisted).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const dfd = require('danfojs-node') as typeof import('danfojs-node');

type AnyRow = Record<string, string | number>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DanfoDF = any;

function toRows(frame: DanfoDF): AnyRow[] {
  const cols: string[] = frame.columns;
  return (frame.values as unknown[][]).map((vals) =>
    Object.fromEntries(cols.map((c, i) => [c, vals[i]])),
  );
}

function sortRows(
  rows: AnyRow[],
  primary: string,
  primaryAsc: boolean,
  secondary: string,
): AnyRow[] {
  return [...rows].sort((a, b) => {
    const av = Number(a[primary]);
    const bv = Number(b[primary]);
    if (av !== bv) return primaryAsc ? av - bv : bv - av;
    return String(a[secondary]).localeCompare(String(b[secondary]));
  });
}

const TESTS: Record<string, (csv: string) => Promise<AnyRow[]>> = {
  top5_stores: async (csv) => {
    const df = await dfd.readCSV(csv);
    const g = df
      .query(df['status'].eq('completed').and(df['currency'].eq('SEK')))
      .groupby(['storeId'])
      .col(['amountOre'])
      .sum()
      .rename({ amountOre_sum: 'gross' });
    return sortRows(toRows(g), 'gross', false, 'storeId')
      .slice(0, 5)
      .map((r) => ({ storeId: String(r.storeId), gross: Number(r.gross) }));
  },

  currency_totals: async (csv) => {
    const df = await dfd.readCSV(csv);
    const g = df
      .query(df['status'].eq('completed'))
      .groupby(['currency'])
      .col(['amountOre'])
      .sum()
      .rename({ amountOre_sum: 'gross' });
    return sortRows(toRows(g), 'gross', false, 'currency').map((r) => ({
      currency: String(r.currency),
      gross: Number(r.gross),
    }));
  },

  status_counts: async (csv) => {
    const df = await dfd.readCSV(csv);
    const g = df
      .groupby(['status'])
      .col(['storeId'])
      .count()
      .rename({ storeId_count: 'n' });
    return toRows(g)
      .map((r) => ({ status: String(r.status), n: Number(r.n) }))
      .sort((a, b) => a.status.localeCompare(b.status));
  },

  pending_count: async (csv) => {
    const df = await dfd.readCSV(csv);
    const pending = df.query(df['status'].eq('pending'));
    return [{ count: Number(pending.shape[0]) }];
  },

  high_value_filter: async (csv) => {
    const df = await dfd.readCSV(csv);
    const hv = df
      .query(df['status'].eq('completed').and(df['amountOre'].ge(40000)))
      .loc({ columns: ['storeId', 'amountOre'] });
    return sortRows(toRows(hv), 'amountOre', false, 'storeId')
      .slice(0, 10)
      .map((r) => ({ storeId: String(r.storeId), amountOre: Number(r.amountOre) }));
  },
};

async function main() {
  const csv = process.argv[2];
  const name = process.argv[3];
  const fn = TESTS[name];
  if (!fn) {
    process.stdout.write(JSON.stringify({ error: `unknown test ${name}` }));
    process.exit(2);
  }

  const rows = await fn(csv);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  process.stdout.write(JSON.stringify({ name, ms, rows }));
}

main().catch((err) => {
  process.stderr.write(String(err));
  process.exit(1);
});
