/**
 * danfo.js worker — one test per fresh process.
 *
 * Scored metric (queryMs): high-res clock around read + query + result rows only.
 * Library import happens before the clock starts (warm / in-process reuse model).
 *
 * danfojs-node has no Parquet reader; uses the twin CSV (identical rows).
 *
 *   node dist/danfo_worker.js <csv> <test_name>
 */

import * as dfd from 'danfojs-node';

type Cell = string | number | boolean;
type Row = Record<string, Cell>;
// Danfo creates column accessors at runtime and supports string equality.
type TextSeries = dfd.Series & { eq(value: string): dfd.Series };
type SalesFrame = Awaited<ReturnType<typeof dfd.readCSV>> & {
  status: TextSeries;
  currency: TextSeries;
  amountOre: dfd.Series;
};

function toRows(frame: Pick<dfd.DataFrame, 'columns' | 'values'>): Row[] {
  const cols = frame.columns;
  const values = frame.values as Cell[][];
  return values.map((vals) => Object.fromEntries(cols.map((c, i) => [c, vals[i]])));
}

function sortRows(rows: Row[], primary: string, primaryAsc: boolean, secondary: string): Row[] {
  return [...rows].sort((a, b) => {
    const av = Number(a[primary]);
    const bv = Number(b[primary]);
    if (av !== bv) return primaryAsc ? av - bv : bv - av;
    return String(a[secondary]).localeCompare(String(b[secondary]));
  });
}

const TESTS: Record<string, (csv: string) => Promise<Row[]>> = {
  top5_stores: async (csv) => {
    const df = (await dfd.readCSV(csv)) as SalesFrame;
    const g = df
      .query(df.status.eq('completed').and(df.currency.eq('SEK')))
      .groupby(['storeId'])
      .col(['amountOre'])
      .sum()
      .rename({ amountOre_sum: 'gross' });
    return sortRows(toRows(g), 'gross', false, 'storeId')
      .slice(0, 5)
      .map((r) => ({ storeId: String(r.storeId), gross: Number(r.gross) }));
  },

  currency_totals: async (csv) => {
    const df = (await dfd.readCSV(csv)) as SalesFrame;
    const g = df
      .query(df.status.eq('completed'))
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
    const g = df.groupby(['status']).col(['storeId']).count().rename({ storeId_count: 'n' });
    return toRows(g)
      .map((r) => ({ status: String(r.status), n: Number(r.n) }))
      .sort((a, b) => a.status.localeCompare(b.status));
  },

  pending_count: async (csv) => {
    const df = (await dfd.readCSV(csv)) as SalesFrame;
    const pending = df.query(df.status.eq('pending'));
    return [{ count: Number(pending.shape[0]) }];
  },

  high_value_filter: async (csv) => {
    const df = (await dfd.readCSV(csv)) as SalesFrame;
    const hv = df
      .query(df.status.eq('completed').and(df.amountOre.ge(40000)))
      .loc({ columns: ['storeId', 'amountOre'] });
    return sortRows(toRows(hv), 'amountOre', false, 'storeId')
      .slice(0, 10)
      .map((r) => ({ storeId: String(r.storeId), amountOre: Number(r.amountOre) }));
  },
};

async function main(): Promise<void> {
  const csv = process.argv[2];
  const name = process.argv[3];
  const fn = TESTS[name];
  if (!csv || !Object.hasOwn(TESTS, name)) {
    process.stdout.write(JSON.stringify({ error: `unknown test ${name}` }));
    process.exit(2);
  }

  // Touch danfo after import (not scored) — mirrors a process that already used the lib.
  new dfd.DataFrame({ x: [1] });

  const t0 = process.hrtime.bigint();
  const rows = await fn(csv);
  const queryMs = Number(process.hrtime.bigint() - t0) / 1e6;
  process.stdout.write(JSON.stringify({ name, queryMs, rows }));
}

main().catch((err) => {
  process.stderr.write(String(err));
  process.exit(1);
});
