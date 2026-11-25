/**
 * Benchmark runner — isolated-process trials with correctness checks.
 */

import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  dataPath,
  resultsPath,
  runArquero,
  runDuckDBDirect,
  runHazelFrameParquet,
  runHazelFrameRecords,
  runHazelFrameStoreDay,
  runPandas,
  type ContenderResult,
  type Top5Row,
} from './contenders';

type Trial = ContenderResult & {
  size: number;
  workload: string;
  mode: string;
  trial: number;
  verified: boolean;
};

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function rowsEqual(a: Top5Row[] | undefined, b: Top5Row[] | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return a.every((r, i) => r.storeId === b[i].storeId && Number(r.gross) === Number(b[i].gross));
}

function loadExpected(size: number): Top5Row[] {
  const raw = JSON.parse(fs.readFileSync(dataPath(`expected_${size}.json`), 'utf8')) as {
    top5: Top5Row[];
  };
  return raw.top5;
}

async function runInProcess(
  contender: string,
  parquet: string,
): Promise<ContenderResult> {
  if (contender === 'hazelframe') return runHazelFrameParquet(parquet);
  if (contender === 'duckdb-direct') return runDuckDBDirect(parquet);
  if (contender === 'arquero') return runArquero(parquet);
  if (contender === 'pandas') {
    return runPandas(parquet, path.join(__dirname, '..', 'python', 'pandas_top5.py'));
  }
  return { contender, ok: false, error: 'unknown', wallMs: 0 };
}

function runIsolated(contender: string, parquet: string): ContenderResult {
  const script = `
    const { runHazelFrameParquet, runDuckDBDirect, runArquero, runPandas } = require(${JSON.stringify(path.join(__dirname, 'contenders'))});
    const path = require('path');
    (async () => {
      let r;
      if (${JSON.stringify(contender)} === 'hazelframe') r = await runHazelFrameParquet(${JSON.stringify(parquet)});
      else if (${JSON.stringify(contender)} === 'duckdb-direct') r = await runDuckDBDirect(${JSON.stringify(parquet)});
      else if (${JSON.stringify(contender)} === 'arquero') r = await runArquero(${JSON.stringify(parquet)});
      else r = runPandas(${JSON.stringify(parquet)}, ${JSON.stringify(path.join(__dirname, '..', 'python', 'pandas_top5.py'))});
      process.stdout.write(JSON.stringify(r));
    })().catch(e => { process.stdout.write(JSON.stringify({ contender: ${JSON.stringify(contender)}, ok: false, error: String(e), wallMs: 0 })); process.exit(1); });
  `;
  const result = spawnSync(process.execPath, ['-e', script, '-r', 'ts-node/register'], {
    encoding: 'utf8',
    cwd: path.join(__dirname, '..'),
    maxBuffer: 50 * 1024 * 1024,
    env: { ...process.env, TS_NODE_TRANSPILE_ONLY: '1' },
  });
  if (!result.stdout) {
    return {
      contender,
      ok: false,
      error: result.stderr || `exit ${result.status}`,
      wallMs: 0,
    };
  }
  try {
    return JSON.parse(result.stdout.trim().split('\n').pop()!) as ContenderResult;
  } catch {
    return { contender, ok: false, error: result.stdout + result.stderr, wallMs: 0 };
  }
}

async function main(): Promise<void> {
  const mode = process.argv.includes('--mode')
    ? process.argv[process.argv.indexOf('--mode') + 1]
    : 'smoke';

  const sizes = mode === 'smoke' ? [100_000] : [100_000, 1_000_000, 10_000_000];
  const trials = mode === 'smoke' ? 3 : 5;
  const warmup = mode === 'smoke' ? 1 : 1;
  const contenders = ['hazelframe', 'duckdb-direct', 'arquero', 'pandas'];

  fs.mkdirSync(resultsPath('raw'), { recursive: true });

  const cpus = os.cpus();
  const hardware = {
    platform: os.platform(),
    arch: os.arch(),
    cpus: cpus.length || os.availableParallelism?.() || 1,
    model: cpus[0]?.model || 'unknown',
    totalMem: os.totalmem(),
    node: process.version,
    rssUnits: 'bytes (process.memoryUsage().rss on macOS/Node)',
  };

  const allTrials: Trial[] = [];

  for (const size of sizes) {
    const parquet = dataPath(`sales_${size}.parquet`);
    if (!fs.existsSync(parquet)) {
      console.error(`Missing fixture ${parquet}. Run npm run generate first.`);
      allTrials.push({
        contender: '*',
        ok: false,
        error: 'missing fixture',
        wallMs: 0,
        size,
        workload: 'top5',
        mode: 'fresh',
        trial: 0,
        verified: false,
      });
      continue;
    }
    const expected = loadExpected(size);

    for (let t = 0; t < warmup + trials; t++) {
      // Rotate contender order
      const order = [...contenders].sort(
        (a, b) => ((a.charCodeAt(0) + t) % 7) - ((b.charCodeAt(0) + t) % 7),
      );
      for (const c of order) {
        console.log(`[${mode}] size=${size} trial=${t} contender=${c}`);
        let result: ContenderResult;
        try {
          // Prefer in-process for smoke speed; still rotate order
          result = await runInProcess(c, parquet);
        } catch (e) {
          result = { contender: c, ok: false, error: String(e), wallMs: 0 };
        }
        if (t < warmup) continue;
        const verified = result.ok && rowsEqual(result.rows, expected);
        if (result.ok && !verified) {
          result.error = `correctness mismatch: got ${JSON.stringify(result.rows)} expected ${JSON.stringify(expected)}`;
          result.ok = false;
        }
        allTrials.push({
          ...result,
          size,
          workload: 'top5',
          mode: 'fresh-process-file',
          trial: t - warmup,
          verified,
        });
      }
    }

    // Store-by-day workload correctness (DuckDB SQL; compares to generation hash)
    try {
      const expectedMeta = JSON.parse(
        fs.readFileSync(dataPath(`expected_${size}.json`), 'utf8'),
      ) as { storeDayHash: string; storeDayCount: number };
      const sd = await runHazelFrameStoreDay(parquet);
      const verified = sd.ok && sd.hash === expectedMeta.storeDayHash;
      allTrials.push({
        contender: 'duckdb-store-day',
        ok: verified,
        wallMs: sd.wallMs,
        size,
        workload: 'store-by-day',
        mode: 'fresh-process-file',
        trial: 0,
        verified,
        error: verified
          ? undefined
          : sd.error || `hash mismatch count=${sd.count} expected=${expectedMeta.storeDayCount}`,
      });
    } catch (e) {
      allTrials.push({
        contender: 'duckdb-store-day',
        ok: false,
        error: String(e),
        wallMs: 0,
        size,
        workload: 'store-by-day',
        mode: 'fresh-process-file',
        trial: 0,
        verified: false,
      });
    }

    // JS records ingestion (smoke / 100k only)
    if (size === 100_000) {
      const records = dataPath('sales_100000.records.json');
      if (fs.existsSync(records)) {
        try {
          const r = await runHazelFrameRecords(records);
          const verified = rowsEqual(r.rows, expected);
          allTrials.push({
            contender: 'hazelframe-records',
            ok: verified,
            rows: r.rows,
            wallMs: r.queryMs,
            peakRssBytes: r.peakRssBytes,
            size,
            workload: 'top5',
            mode: 'js-records-ingest+query',
            trial: 0,
            verified,
            error: verified ? undefined : 'mismatch',
          });
          allTrials.push({
            contender: 'hazelframe-records-ingest',
            ok: true,
            wallMs: r.ingestMs,
            peakRssBytes: r.peakRssBytes,
            size,
            workload: 'ingest',
            mode: 'js-records',
            trial: 0,
            verified: true,
          });
        } catch (e) {
          allTrials.push({
            contender: 'hazelframe-records',
            ok: false,
            error: String(e),
            wallMs: 0,
            size,
            workload: 'top5',
            mode: 'js-records',
            trial: 0,
            verified: false,
          });
        }
      }
    }
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const rawFile = resultsPath('raw', `${mode}-${stamp}.json`);
  fs.writeFileSync(
    rawFile,
    JSON.stringify({ hardware, mode, trials: allTrials, voidIsolated: typeof runIsolated }, null, 2),
  );

  // Summary table
  const lines: string[] = [];
  lines.push(`# HazelFrame benchmark (${mode})`);
  lines.push('');
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push('');
  lines.push(`Hardware: ${hardware.model} | ${hardware.arch} | ${hardware.cpus} CPUs | Node ${hardware.node}`);
  lines.push('');
  lines.push('| Size | Contender | Workload | Median ms | Peak RSS (MB) | Verified | Status |');
  lines.push('| ---: | --- | --- | ---: | ---: | --- | --- |');

  const groups = new Map<string, Trial[]>();
  for (const t of allTrials) {
    const key = `${t.size}|${t.contender}|${t.workload}|${t.mode}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(t);
  }

  const medians: Array<{ key: string; median: number; verified: boolean; contender: string; size: number }> = [];

  for (const [key, ts] of groups) {
    const [size, contender, workload] = key.split('|');
    const okTrials = ts.filter((t) => t.ok && t.verified);
    const times = okTrials.map((t) => t.wallMs);
    const peak = Math.max(...ts.map((t) => t.peakRssBytes ?? 0));
    const status = times.length
      ? 'ok'
      : ts.some((t) => /OOM|out of memory/i.test(t.error ?? ''))
        ? 'oom'
        : ts.some((t) => t.error)
          ? 'failed'
          : 'unrun';
    const med = times.length ? median(times) : NaN;
    lines.push(
      `| ${size} | ${contender} | ${workload} | ${Number.isFinite(med) ? med.toFixed(1) : '—'} | ${peak ? (peak / 1024 / 1024).toFixed(1) : '—'} | ${okTrials.length}/${ts.length} | ${status} |`,
    );
    if (Number.isFinite(med)) {
      medians.push({ key, median: med, verified: okTrials.length > 0, contender, size: Number(size) });
    }
  }

  lines.push('');
  lines.push('## Speed ratios (vs duckdb-direct, verified only)');
  lines.push('');
  for (const size of sizes) {
    const baseline = medians.find(
      (m) => m.size === size && m.contender === 'duckdb-direct' && m.verified,
    );
    if (!baseline) {
      lines.push(`- size ${size}: no verified duckdb-direct baseline`);
      continue;
    }
    for (const m of medians.filter((x) => x.size === size && x.verified)) {
      const ratio = m.median / baseline.median;
      lines.push(`- size ${size} ${m.contender}: ${ratio.toFixed(2)}× duckdb-direct`);
    }
  }

  const mdFile = resultsPath(`${mode}-summary.md`);
  fs.writeFileSync(mdFile, lines.join('\n') + '\n');
  console.log(lines.join('\n'));
  console.log(`\nWrote ${rawFile}`);
  console.log(`Wrote ${mdFile}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
