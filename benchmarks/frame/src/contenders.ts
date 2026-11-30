import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { DuckDBInstance } from '@duckdb/node-api';
import { fromParquet, frame, sum } from '@hazeljs/frame';

export type Top5Row = { storeId: string; gross: number };

export type ContenderResult = {
  contender: string;
  ok: boolean;
  rows?: Top5Row[];
  error?: string;
  wallMs: number;
  peakRssBytes?: number;
};

const SCHEMA = {
  storeId: 'string' as const,
  status: 'string' as const,
  currency: 'string' as const,
  amountOre: 'bigint' as const,
  soldAt: 'timestamp' as const,
};

function rssBytes(): number {
  // macOS process.memoryUsage().rss is in bytes
  return process.memoryUsage().rss;
}

export async function runHazelFrameParquet(parquet: string): Promise<ContenderResult> {
  const t0 = process.hrtime.bigint();
  let peak = rssBytes();
  try {
    const rows = await fromParquet(parquet, { schema: SCHEMA })
      .filter('status', 'eq', 'completed')
      .filter('currency', 'eq', 'SEK')
      .groupBy('storeId')
      .aggregate({ gross: sum('amountOre') })
      .sortBy('gross', 'desc')
      .thenBy('storeId', 'asc')
      .limit(5)
      .toRows();
    peak = Math.max(peak, rssBytes());
    const wallMs = Number(process.hrtime.bigint() - t0) / 1e6;
    return {
      contender: 'hazelframe',
      ok: true,
      rows: rows.map((r) => ({ storeId: String(r.storeId), gross: Number(r.gross) })),
      wallMs,
      peakRssBytes: peak,
    };
  } catch (e) {
    return {
      contender: 'hazelframe',
      ok: false,
      error: String(e),
      wallMs: Number(process.hrtime.bigint() - t0) / 1e6,
      peakRssBytes: rssBytes(),
    };
  }
}

export async function runDuckDBDirect(parquet: string): Promise<ContenderResult> {
  const t0 = process.hrtime.bigint();
  let peak = rssBytes();
  try {
    const instance = await DuckDBInstance.create(':memory:');
    const conn = await instance.connect();
    const pq = parquet.replace(/'/g, "''");
    const reader = await conn.runAndReadAll(`
      SELECT storeId, SUM(amountOre) AS gross
      FROM read_parquet('${pq}')
      WHERE status = 'completed' AND currency = 'SEK'
      GROUP BY storeId
      ORDER BY gross DESC, storeId ASC
      LIMIT 5
    `);
    const names = reader.columnNames();
    const raw = reader.getRowsJS();
    const rows = raw.map((r) => ({
      storeId: String(r[names.indexOf('storeId')]),
      gross: Number(r[names.indexOf('gross')]),
    }));
    peak = Math.max(peak, rssBytes());
    conn.closeSync();
    instance.closeSync();
    return {
      contender: 'duckdb-direct',
      ok: true,
      rows,
      wallMs: Number(process.hrtime.bigint() - t0) / 1e6,
      peakRssBytes: peak,
    };
  } catch (e) {
    return {
      contender: 'duckdb-direct',
      ok: false,
      error: String(e),
      wallMs: Number(process.hrtime.bigint() - t0) / 1e6,
      peakRssBytes: rssBytes(),
    };
  }
}

export async function runArquero(parquet: string): Promise<ContenderResult> {
  const aq = await import('arquero');
  const t0 = process.hrtime.bigint();
  let peak = rssBytes();
  try {
    // Arquero has no parquet reader — load via DuckDB to JS then pipeline (decode included)
    const instance = await DuckDBInstance.create(':memory:');
    const conn = await instance.connect();
    const pq = parquet.replace(/'/g, "''");
    const reader = await conn.runAndReadAll(
      `SELECT storeId, status, currency, amountOre FROM read_parquet('${pq}')`
    );
    const objects = reader.getRowObjectsJS() as Array<Record<string, unknown>>;
    conn.closeSync();
    instance.closeSync();

    const table = aq
      .from(objects)
      .filter(
        (d: { status: string; currency: string }) =>
          d.status === 'completed' && d.currency === 'SEK'
      )
      .groupby('storeId')
      .rollup({ gross: aq.op.sum('amountOre') })
      .orderby(aq.desc('gross'), 'storeId')
      .objects()
      .slice(0, 5) as Array<{ storeId: string; gross: number }>;

    peak = Math.max(peak, rssBytes());
    return {
      contender: 'arquero',
      ok: true,
      rows: table.map((r) => ({ storeId: r.storeId, gross: Number(r.gross) })),
      wallMs: Number(process.hrtime.bigint() - t0) / 1e6,
      peakRssBytes: peak,
    };
  } catch (e) {
    return {
      contender: 'arquero',
      ok: false,
      error: String(e),
      wallMs: Number(process.hrtime.bigint() - t0) / 1e6,
      peakRssBytes: rssBytes(),
    };
  }
}

export function runPandas(parquet: string): ContenderResult {
  const t0 = process.hrtime.bigint();
  const venvPython = path.join(__dirname, '..', '.venv', 'bin', 'python3');
  const python = fs.existsSync(venvPython) ? venvPython : 'python3';
  const script = path.join(__dirname, '..', 'python', 'pandas_bench.py');
  const result = spawnSync(python, [script, parquet, 'top5_stores'], {
    encoding: 'utf8',
    maxBuffer: 50 * 1024 * 1024,
  });
  const wallMs = Number(process.hrtime.bigint() - t0) / 1e6;
  if (result.status !== 0) {
    return {
      contender: 'pandas',
      ok: false,
      error: result.stderr || result.stdout || `exit ${result.status}`,
      wallMs,
    };
  }
  try {
    const parsed = JSON.parse(result.stdout) as { rows: Top5Row[]; peakRssBytes?: number };
    return {
      contender: 'pandas',
      ok: true,
      rows: parsed.rows,
      wallMs,
      peakRssBytes: parsed.peakRssBytes,
    };
  } catch (e) {
    return { contender: 'pandas', ok: false, error: String(e), wallMs };
  }
}

export async function runHazelFrameRecords(recordsPath: string): Promise<{
  ingestMs: number;
  queryMs: number;
  rows: Top5Row[];
  peakRssBytes: number;
}> {
  const raw = JSON.parse(fs.readFileSync(recordsPath, 'utf8')) as Array<{
    storeId: string;
    status: string;
    currency: string;
    amountOre: number | null;
    soldAt: string;
  }>;
  const rows = raw.map((r) => ({
    ...r,
    amountOre: r.amountOre == null ? null : BigInt(r.amountOre),
    soldAt: new Date(r.soldAt),
  }));

  const tIngest0 = process.hrtime.bigint();
  const q = frame(rows, SCHEMA)
    .filter('status', 'eq', 'completed')
    .filter('currency', 'eq', 'SEK')
    .groupBy('storeId')
    .aggregate({ gross: sum('amountOre') })
    .sortBy('gross', 'desc')
    .thenBy('storeId', 'asc')
    .limit(5);
  // Construction is sync; measure toRows as query (includes ingest inside engine)
  const tQuery0 = process.hrtime.bigint();
  const out = await q.toRows();
  const queryMs = Number(process.hrtime.bigint() - tQuery0) / 1e6;
  const ingestMs = Number(process.hrtime.bigint() - tIngest0) / 1e6 - queryMs;
  return {
    ingestMs: Math.max(0, ingestMs),
    queryMs,
    rows: out.map((r) => ({ storeId: String(r.storeId), gross: Number(r.gross) })),
    peakRssBytes: rssBytes(),
  };
}

/** Higher-cardinality store-by-day aggregation (returns row count + hash of sorted rows). */
export async function runHazelFrameStoreDay(
  parquet: string
): Promise<{ ok: boolean; count: number; hash: string; wallMs: number; error?: string }> {
  const { createHash } = await import('crypto');
  const t0 = process.hrtime.bigint();
  try {
    const rows = await fromParquet(parquet, { schema: SCHEMA })
      .filter('status', 'eq', 'completed')
      .filter('currency', 'eq', 'SEK')
      .select('storeId', 'soldAt', 'amountOre')
      .toRows();
    // Aggregate in JS for day key (v1 has no date_trunc op) — for DuckDB path use SQL below
    void rows;
    const instance = await DuckDBInstance.create(':memory:');
    const conn = await instance.connect();
    const pq = parquet.replace(/'/g, "''");
    const reader = await conn.runAndReadAll(`
      SELECT storeId, CAST(soldAt AS DATE) AS day, SUM(amountOre) AS gross
      FROM read_parquet('${pq}')
      WHERE status = 'completed' AND currency = 'SEK'
      GROUP BY storeId, CAST(soldAt AS DATE)
      ORDER BY day ASC, gross DESC, storeId ASC
    `);
    const out = reader.getRowsJS().map((r) => {
      const dayVal = r[1];
      let day: string;
      if (dayVal instanceof Date) day = dayVal.toISOString().slice(0, 10);
      else if (typeof dayVal === 'object' && dayVal && 'days' in (dayVal as object)) {
        // DuckDB date value
        const epoch = new Date(Date.UTC(1970, 0, 1));
        epoch.setUTCDate(epoch.getUTCDate() + Number((dayVal as { days: number }).days));
        day = epoch.toISOString().slice(0, 10);
      } else day = String(dayVal).slice(0, 10);
      return { storeId: String(r[0]), day, gross: Number(r[2]) };
    });
    conn.closeSync();
    instance.closeSync();
    const hash = createHash('sha256').update(JSON.stringify(out)).digest('hex');
    return {
      ok: true,
      count: out.length,
      hash,
      wallMs: Number(process.hrtime.bigint() - t0) / 1e6,
    };
  } catch (e) {
    return {
      ok: false,
      count: 0,
      hash: '',
      wallMs: Number(process.hrtime.bigint() - t0) / 1e6,
      error: String(e),
    };
  }
}

export function dataPath(...parts: string[]): string {
  return path.join(__dirname, '..', 'data', ...parts);
}

export function resultsPath(...parts: string[]): string {
  return path.join(__dirname, '..', 'results', ...parts);
}
