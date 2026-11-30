/**
 * Deterministic synthetic sales fixture generator.
 * Generates Parquet outside timed runs; records independent expected results.
 */

import { createHash } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { DuckDBInstance } from '@duckdb/node-api';

const DATA_DIR = path.join(__dirname, '..', 'data');
const FIXED_SEED = 0x5eedf00d;

type SaleRow = {
  storeId: string;
  status: string;
  currency: string;
  amountOre: number | null;
  soldAt: string;
};

function mulberry32(a: number): () => number {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STORES = [
  'STH',
  'MAL',
  'GOT',
  'UPP',
  'VAX',
  'ORE',
  'LUL',
  'KAL',
  'HEL',
  'JON',
  'UMU',
  'KAR',
  'SUN',
  'VIS',
  'YST',
];

function pickStore(rng: () => number): string {
  const x = rng();
  if (x < 0.25) return STORES[0];
  if (x < 0.4) return STORES[1];
  if (x < 0.5) return STORES[2];
  return STORES[Math.floor(rng() * STORES.length)];
}

function generateRows(n: number, seed: number): SaleRow[] {
  const rng = mulberry32(seed);
  const base = Date.UTC(2024, 2, 11, 0, 0, 0);
  const rows: SaleRow[] = [];
  for (let i = 0; i < n; i++) {
    const statusRoll = rng();
    const currencyRoll = rng();
    const nullRoll = rng();
    rows.push({
      storeId: pickStore(rng),
      status: statusRoll < 0.85 ? 'completed' : statusRoll < 0.95 ? 'pending' : 'refunded',
      currency: currencyRoll < 0.8 ? 'SEK' : currencyRoll < 0.9 ? 'EUR' : 'DKK',
      amountOre: nullRoll < 0.02 ? null : Math.floor(rng() * 50_000) + 1,
      soldAt: new Date(base + Math.floor(rng() * 7 * 24 * 3600 * 1000)).toISOString(),
    });
  }
  rows[0] = {
    storeId: 'STH',
    status: 'completed',
    currency: 'SEK',
    amountOre: 1000,
    soldAt: new Date(base + 1000).toISOString(),
  };
  rows[1] = {
    storeId: 'GOT',
    status: 'completed',
    currency: 'SEK',
    amountOre: 1000,
    soldAt: new Date(base + 2000).toISOString(),
  };
  return rows;
}

function expectedTop5(rows: SaleRow[]): Array<{ storeId: string; gross: number }> {
  const map = new Map<string, number>();
  for (const r of rows) {
    if (r.status !== 'completed' || r.currency !== 'SEK' || r.amountOre == null) continue;
    map.set(r.storeId, (map.get(r.storeId) ?? 0) + r.amountOre);
  }
  return [...map.entries()]
    .map(([storeId, gross]) => ({ storeId, gross }))
    .sort((a, b) => b.gross - a.gross || a.storeId.localeCompare(b.storeId))
    .slice(0, 5);
}

function expectedStoreDay(rows: SaleRow[]): Array<{ storeId: string; day: string; gross: number }> {
  const map = new Map<string, number>();
  for (const r of rows) {
    if (r.status !== 'completed' || r.currency !== 'SEK' || r.amountOre == null) continue;
    const day = r.soldAt.slice(0, 10);
    const key = `${r.storeId}|${day}`;
    map.set(key, (map.get(key) ?? 0) + r.amountOre);
  }
  return [...map.entries()]
    .map(([k, gross]) => {
      const [storeId, day] = k.split('|');
      return { storeId, day, gross };
    })
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) || b.gross - a.gross || a.storeId.localeCompare(b.storeId)
    );
}

async function writeParquet(file: string, rows: SaleRow[]): Promise<void> {
  const csv = file.replace(/\.parquet$/, '.csv');
  const header = 'storeId,status,currency,amountOre,soldAt\n';
  const body = rows
    .map((r) =>
      [
        r.storeId,
        r.status,
        r.currency,
        r.amountOre == null ? '' : String(r.amountOre),
        r.soldAt,
      ].join(',')
    )
    .join('\n');
  fs.writeFileSync(csv, header + body);

  const instance = await DuckDBInstance.create(':memory:');
  const conn = await instance.connect();
  try {
    const csvEsc = csv.replace(/'/g, "''");
    const pqEsc = file.replace(/'/g, "''");
    await conn.run(
      `COPY (
         SELECT storeId, status, currency,
                TRY_CAST(amountOre AS BIGINT) AS amountOre,
                CAST(soldAt AS TIMESTAMP) AS soldAt
         FROM read_csv_auto('${csvEsc}')
       ) TO '${pqEsc}' (FORMAT PARQUET)`
    );
  } finally {
    conn.closeSync();
    instance.closeSync();
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  let sizes = [100_000, 1_000_000, 10_000_000];
  const idx = args.indexOf('--sizes');
  if (idx >= 0 && args[idx + 1]) {
    sizes = args[idx + 1].split(',').map((s) => Number(s.trim()));
  }

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const meta: Record<string, unknown> = {
    seed: FIXED_SEED,
    generatedAt: new Date().toISOString(),
    sizes: {} as Record<string, unknown>,
  };

  for (const n of sizes) {
    console.log(`Generating n=${n}...`);
    const rows = generateRows(n, FIXED_SEED ^ n);
    const parquet = path.join(DATA_DIR, `sales_${n}.parquet`);
    const expectedPath = path.join(DATA_DIR, `expected_${n}.json`);
    await writeParquet(parquet, rows);
    const buf = fs.readFileSync(parquet);
    const hash = createHash('sha256').update(buf).digest('hex');
    const top5 = expectedTop5(rows);
    const storeDay = expectedStoreDay(rows);
    fs.writeFileSync(
      expectedPath,
      JSON.stringify({
        top5,
        storeDayHash: createHash('sha256').update(JSON.stringify(storeDay)).digest('hex'),
        storeDayCount: storeDay.length,
        storeDay: n <= 1_000_000 ? storeDay : undefined,
      })
    );
    if (n === 100_000) {
      fs.writeFileSync(path.join(DATA_DIR, 'sales_100000.records.json'), JSON.stringify(rows));
    }
    (meta.sizes as Record<string, unknown>)[String(n)] = {
      rows: n,
      parquetBytes: buf.length,
      csvBytes: fs.statSync(parquet.replace(/\.parquet$/, '.csv')).size,
      sha256: hash,
      schema: {
        storeId: 'string',
        status: 'string',
        currency: 'string',
        amountOre: 'bigint',
        soldAt: 'timestamp',
      },
    };
    console.log(`  wrote ${parquet} (${buf.length} bytes, sha256=${hash.slice(0, 12)}…)`);
  }

  fs.writeFileSync(path.join(DATA_DIR, 'manifest.json'), JSON.stringify(meta, null, 2));
  console.log('Done.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
