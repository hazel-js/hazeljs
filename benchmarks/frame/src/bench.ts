/**
 * HazelFrame vs SDA vs pandas vs danfo.js — justifiable process-level benchmark.
 *
 * For every test, EACH side runs in a fresh process:
 *   • HazelFrame → new Node process  (src/hazel_worker.ts)  — Parquet (DuckDB)
 *   • SDA        → new Node process  (src/sda_worker.ts)    — Parquet (DuckDB)
 *   • pandas     → new Python process (python/pandas_bench.py) — Parquet
 *   • danfo.js   → new Node process  (src/danfo_worker.ts)  — twin CSV
 *                 (danfojs-node has no Parquet reader)
 *
 * Each worker times from process start: boot → import → read → query.
 * The parent only orchestrates and checks correctness.
 *
 *   npm start
 *   npm start -- 1000000
 */

import { spawnSync } from 'child_process';
import { createHash } from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DuckDBInstance } from '@duckdb/node-api';

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const SEED = 0x5eedf00d;
const N = parseSize(process.argv[2] ?? '100000');

type AnyRow = Record<string, string | number>;
type RawSale = {
  storeId: string;
  status: string;
  currency: string;
  amountOre: number;
  soldAt: string;
};

type TestMeta = {
  name: string;
  description: string;
  expectFrom: (sales: RawSale[]) => AnyRow[];
};

const TESTS: TestMeta[] = [
  {
    name: 'top5_stores',
    description: 'completed + SEK → groupby store → sum → top 5',
    expectFrom: (sales) =>
      topN(
        sumBy(
          sales.filter((r) => r.status === 'completed' && r.currency === 'SEK'),
          (r) => r.storeId,
          (r) => r.amountOre,
        ),
        'storeId',
        5,
      ),
  },
  {
    name: 'currency_totals',
    description: 'completed → groupby currency → sum',
    expectFrom: (sales) =>
      topN(
        sumBy(
          sales.filter((r) => r.status === 'completed'),
          (r) => r.currency,
          (r) => r.amountOre,
        ),
        'currency',
        Infinity,
      ),
  },
  {
    name: 'status_counts',
    description: 'groupby status → count',
    expectFrom: (sales) => {
      const map = new Map<string, number>();
      for (const r of sales) map.set(r.status, (map.get(r.status) ?? 0) + 1);
      return [...map.entries()]
        .map(([status, n]) => ({ status, n }))
        .sort((a, b) => a.status.localeCompare(b.status));
    },
  },
  {
    name: 'pending_count',
    description: 'filter pending → count',
    expectFrom: (sales) => [{ count: sales.filter((r) => r.status === 'pending').length }],
  },
  {
    name: 'high_value_filter',
    description: 'completed + amount >= 40000 → top 10',
    expectFrom: (sales) =>
      sales
        .filter((r) => r.status === 'completed' && r.amountOre >= 40000)
        .map((r) => ({ storeId: r.storeId, amountOre: r.amountOre }))
        .sort((a, b) => b.amountOre - a.amountOre || a.storeId.localeCompare(b.storeId))
        .slice(0, 10),
  },
];

async function main() {
  console.log(`\nHazelFrame vs SDA vs pandas vs danfo.js — ${TESTS.length} tests\n`);
  console.log(`Machine: ${os.cpus()[0]?.model ?? 'unknown'} | ${os.arch()} | Node ${process.version}`);
  console.log(`Rows:    ${N.toLocaleString()}`);
  console.log(`Timing:  fresh process each side — start → import → read → query`);
  console.log(
    `I/O:     HazelFrame + SDA + pandas = Parquet; danfo.js = twin CSV (no Parquet reader)`,
  );
  console.log(`Engines: HazelFrame + SDA both DuckDB; pandas = pyarrow; danfo = JS in-memory\n`);

  fs.mkdirSync(DATA, { recursive: true });
  const parquet = path.join(DATA, `sales_${N}.parquet`);
  const csvPath = parquet.replace(/\.parquet$/, '.csv');
  const expectedPath = path.join(DATA, `expected_all_${N}.json`);

  if (!fs.existsSync(parquet) || !fs.existsSync(csvPath)) {
    console.log('Generating data…');
    await generate(N, parquet);
  }

  const sales = loadSalesCsv(csvPath);
  const expectedAll: Record<string, AnyRow[]> = {};
  for (const t of TESTS) expectedAll[t.name] = t.expectFrom(sales);
  fs.writeFileSync(expectedPath, JSON.stringify(expectedAll));

  // OS / page-cache warm-up (not scored)
  runHazelProcess(parquet, TESTS[0].name);
  runSdaProcess(parquet, TESTS[0].name);
  runPandasProcess(parquet, TESTS[0].name);
  runDanfoProcess(csvPath, TESTS[0].name);

  console.log(
    '| Test               | HazelFrame | SDA       | pandas    | danfo.js  | Verified |',
  );
  console.log(
    '| ------------------ | ---------: | --------: | --------: | --------: | -------- |',
  );

  for (const t of TESTS) {
    const expected = expectedAll[t.name];
    try {
      const hf = runHazelProcess(parquet, t.name);
      const sda = runSdaProcess(parquet, t.name);
      const pd = runPandasProcess(parquet, t.name);
      const df = runDanfoProcess(csvPath, t.name);
      check(`${t.name}/hazel`, hf.rows, expected);
      check(`${t.name}/sda`, sda.rows, expected);
      check(`${t.name}/pandas`, pd.rows, expected);
      check(`${t.name}/danfo`, df.rows, expected);

      console.log(
        `| ${t.name.padEnd(18)} | ${fmt(hf.ms).padStart(10)} | ${fmt(sda.ms).padStart(9)} | ${fmt(pd.ms).padStart(9)} | ${fmt(df.ms).padStart(9)} | ok       |`,
      );
    } catch (e) {
      console.log(
        `| ${t.name.padEnd(18)} |          — |         — |         — |         — | FAIL     |`,
      );
      console.error(`  ${e}\n`);
      process.exitCode = 1;
    }
  }

  console.log('\nEach number = full child process (boot + import + read + query).');
  console.log('SDA = @nshiab/simple-data-analysis (also DuckDB + Parquet).');
  console.log('danfo.js reads the twin CSV; others read Parquet.');
  console.log('Tests:');
  for (const t of TESTS) console.log(`  • ${t.name} — ${t.description}`);
  console.log('');
}

function runHazelProcess(parquet: string, testName: string): { ms: number; rows: AnyRow[] } {
  const worker = path.join(__dirname, 'hazel_worker.ts');
  const r = spawnSync(
    process.execPath,
    ['-r', 'ts-node/register/transpile-only', worker, parquet, testName],
    {
      encoding: 'utf8',
      cwd: ROOT,
      env: { ...process.env, TS_NODE_TRANSPILE_ONLY: '1' },
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  if (r.status !== 0) {
    throw new Error(`HazelFrame ${testName} failed: ${r.stderr || r.stdout}`);
  }
  return JSON.parse(r.stdout.trim()) as { ms: number; rows: AnyRow[] };
}

function runSdaProcess(parquet: string, testName: string): { ms: number; rows: AnyRow[] } {
  const worker = path.join(__dirname, 'sda_worker.ts');
  const r = spawnSync(
    process.execPath,
    ['-r', 'ts-node/register/transpile-only', worker, parquet, testName],
    {
      encoding: 'utf8',
      cwd: ROOT,
      env: { ...process.env, TS_NODE_TRANSPILE_ONLY: '1' },
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  if (r.status !== 0) {
    throw new Error(`SDA ${testName} failed: ${r.stderr || r.stdout}`);
  }
  return JSON.parse(r.stdout.trim()) as { ms: number; rows: AnyRow[] };
}

function runPandasProcess(parquet: string, testName: string): { ms: number; rows: AnyRow[] } {
  const py = fs.existsSync(path.join(ROOT, '.venv', 'bin', 'python3'))
    ? path.join(ROOT, '.venv', 'bin', 'python3')
    : 'python3';
  const script = path.join(ROOT, 'python', 'pandas_bench.py');
  const r = spawnSync(py, [script, parquet, testName], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });
  if (r.status !== 0) {
    throw new Error(`pandas ${testName} failed: ${r.stderr || r.stdout}`);
  }
  return JSON.parse(r.stdout.trim()) as { ms: number; rows: AnyRow[] };
}

function runDanfoProcess(csv: string, testName: string): { ms: number; rows: AnyRow[] } {
  const worker = path.join(__dirname, 'danfo_worker.ts');
  const r = spawnSync(
    process.execPath,
    ['-r', 'ts-node/register/transpile-only', worker, csv, testName],
    {
      encoding: 'utf8',
      cwd: ROOT,
      env: { ...process.env, TS_NODE_TRANSPILE_ONLY: '1' },
      maxBuffer: 32 * 1024 * 1024,
    },
  );
  if (r.status !== 0) {
    throw new Error(`danfo.js ${testName} failed: ${r.stderr || r.stdout}`);
  }
  return JSON.parse(r.stdout.trim()) as { ms: number; rows: AnyRow[] };
}

function sumBy<T>(
  rows: T[],
  keyFn: (r: T) => string,
  valFn: (r: T) => number,
): Array<{ key: string; gross: number }> {
  const map = new Map<string, number>();
  for (const r of rows) {
    const k = keyFn(r);
    map.set(k, (map.get(k) ?? 0) + valFn(r));
  }
  return [...map.entries()].map(([key, gross]) => ({ key, gross }));
}

function topN(
  rows: Array<{ key: string; gross: number }>,
  keyName: string,
  n: number,
): AnyRow[] {
  return rows
    .map((r) => ({ [keyName]: r.key, gross: r.gross }))
    .sort(
      (a, b) =>
        Number(b.gross) - Number(a.gross) ||
        String(a[keyName]).localeCompare(String(b[keyName])),
    )
    .slice(0, n);
}

async function generate(n: number, parquet: string): Promise<void> {
  const rng = mulberry32(SEED ^ n);
  const stores = ['STH', 'MAL', 'GOT', 'UPP', 'VAX', 'ORE', 'LUL', 'KAL', 'HEL', 'JON', 'UMU', 'VIS'];
  const base = Date.UTC(2024, 2, 11);
  const csv = parquet.replace(/\.parquet$/, '.csv');
  const out = fs.createWriteStream(csv);
  out.write('storeId,status,currency,amountOre,soldAt\n');
  for (let i = 0; i < n; i++) {
    const storeId = stores[Math.floor(rng() * stores.length)];
    const status = rng() < 0.85 ? 'completed' : 'pending';
    const currency = rng() < 0.8 ? 'SEK' : 'EUR';
    const amountOre = Math.floor(rng() * 50_000) + 1;
    const soldAt = new Date(base + Math.floor(rng() * 7 * 86400000)).toISOString();
    out.write(`${storeId},${status},${currency},${amountOre},${soldAt}\n`);
  }
  await new Promise<void>((resolve, reject) => {
    out.end(() => resolve());
    out.on('error', reject);
  });

  const instance = await DuckDBInstance.create(':memory:');
  const conn = await instance.connect();
  await conn.run(
    `COPY (
       SELECT storeId, status, currency,
              TRY_CAST(amountOre AS BIGINT) AS amountOre,
              CAST(soldAt AS TIMESTAMP) AS soldAt
       FROM read_csv_auto('${csv.replace(/'/g, "''")}')
     ) TO '${parquet.replace(/'/g, "''")}' (FORMAT PARQUET)`,
  );
  conn.closeSync();
  instance.closeSync();
  const hash = createHash('sha256').update(fs.readFileSync(parquet)).digest('hex').slice(0, 12);
  console.log(`  wrote ${path.basename(parquet)} (${hash}…)\n`);
}

function loadSalesCsv(csv: string): RawSale[] {
  return fs
    .readFileSync(csv, 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => {
      const [storeId, status, currency, amountOre, soldAt] = line.split(',');
      return { storeId, status, currency, amountOre: Number(amountOre), soldAt };
    });
}

function check(name: string, got: AnyRow[], expected: AnyRow[]) {
  const norm = (rows: AnyRow[]) => JSON.stringify(rows);
  if (norm(got) !== norm(expected)) {
    throw new Error(
      `${name} mismatch\n got: ${norm(got).slice(0, 280)}\n exp: ${norm(expected).slice(0, 280)}`,
    );
  }
}

function fmt(ms: number): string {
  if (!ms) return '—';
  return ms < 1000 ? `${ms.toFixed(1)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

function parseSize(s: string): number {
  if (/e/i.test(s)) return Math.round(Number(s));
  return Number(s.replace(/_/g, ''));
}

function mulberry32(a: number): () => number {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
