import { performance } from 'node:perf_hooks';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import * as hazel from '@hazeljs/stats';
import { describeFrame, collectFrameColumns } from '@hazeljs/stats/frame';
import { fromCsv, resetEngine } from '@hazeljs/frame';
import * as ss from 'simple-statistics';
import { jStat } from 'jstat';

const { shapiro } = JSON.parse(
  fs.readFileSync(
    path.resolve(__dirname, '../../../packages/stats/src/__fixtures__/phase_two_reference.json'),
    'utf8'
  )
) as { shapiro: { values: number[]; statistic: number; pValue: number }[] };

const repetitions = 9;
const columns = {
  hazel: 'Hazel',
  simpleStatistics: 'simple-stat',
  jStat: 'jStat',
  frameMaterialized: 'Frame + JS',
} as const;

type Contender = keyof typeof columns;
type TimingField = `${Contender}MedianMs`;
type Settings = { groupSize?: number; nResamples?: number; partitions?: number };
type WorkloadResult = { op: string; n: number; settings?: Settings } & Partial<
  Record<TimingField, number>
>;
type Runner<T> = () => T | Promise<T>;

function seedVec(n: number, seed: number): Float64Array {
  return Float64Array.from({ length: n }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  });
}

function close(actual: unknown, expected: number, atol = 1e-10, rtol = 1e-8): void {
  if (actual === expected || (Number.isNaN(actual) && Number.isNaN(expected))) return;
  if (
    typeof actual !== 'number' ||
    !Number.isFinite(actual) ||
    !Number.isFinite(expected) ||
    Math.abs(actual - expected) > atol + rtol * Math.abs(expected)
  ) {
    throw new Error(`Expected ${expected}, received ${actual}`);
  }
}

function checkFields(
  actual: object,
  expected: Record<string, number> | readonly number[],
  atol?: number,
  rtol?: number
): void {
  for (const [key, value] of Object.entries(expected)) {
    try {
      close((actual as Record<string, unknown>)[key], value, atol, rtol);
    } catch (error) {
      throw new Error(`${key}: ${error instanceof Error ? error.message : String(error)}`, {
        cause: error,
      });
    }
  }
}

async function measure<T>(run: Runner<T>, verify: (result: T) => void): Promise<number> {
  verify(await run());
  const samples = [];
  for (let i = 0; i < repetitions; i++) {
    const start = performance.now();
    let result = run();
    if (result instanceof Promise) result = await result;
    samples.push(performance.now() - start);
    verify(result);
  }
  samples.sort((a, b) => a - b);
  return samples[(samples.length - 1) / 2];
}

function welchStatistic(
  x: number[],
  y: number[],
  mean: (values: number[]) => number,
  variance: (values: number[]) => number
): number {
  return (mean(x) - mean(y)) / Math.sqrt(variance(x) / x.length + variance(y) / y.length);
}

async function benchmark(n: number, directory: string): Promise<WorkloadResult[]> {
  const x = seedVec(n, 42);
  const y = seedVec(n, 99);
  const shifted = y.map((value) => value + 0.005);
  const xArray = Array.from(x);
  const yArray = Array.from(y);
  const shiftedArray = Array.from(shifted);
  const sampleVariance = (values: number[]) => jStat.variance(values, true);
  const baseline = { mean: ss.mean(xArray), variance: ss.sampleVariance(xArray) };
  const rich = hazel.describe(x);
  checkFields(rich, {
    ...baseline,
    median: ss.median(xArray),
    min: ss.min(xArray),
    max: ss.max(xArray),
  });
  const welch = welchStatistic(xArray, shiftedArray, ss.mean, ss.sampleVariance);
  const correlation = ss.sampleCorrelation(xArray, yArray);
  const covariance = ss.sampleCovariance(xArray, yArray);
  const rows: WorkloadResult[] = [];

  async function record<T>(
    op: string,
    size: number,
    runners: Partial<Record<Contender, Runner<T>>>,
    verify: (result: T) => void,
    settings?: Settings
  ): Promise<void> {
    const row: WorkloadResult = { op, n: size, ...(settings && { settings }) };
    for (const name of Object.keys(runners) as Contender[]) {
      const run = runners[name]!;
      try {
        row[`${name}MedianMs`] = await measure(run, verify);
      } catch (error) {
        throw new Error(
          `${op} (${name}): ${error instanceof Error ? error.message : String(error)}`,
          { cause: error }
        );
      }
    }
    rows.push(row);
  }

  await record(
    'mean_var',
    n,
    {
      hazel: () => hazel.meanAndVariance(x),
      simpleStatistics: () => ({ mean: ss.mean(xArray), variance: ss.sampleVariance(xArray) }),
      jStat: () => ({ mean: jStat.mean(xArray), variance: sampleVariance(xArray) }),
    },
    (result) => checkFields(result, baseline)
  );
  await record('describe_rich', n, { hazel: () => hazel.describe(x) }, (result) =>
    checkFields(result, rich)
  );
  await record(
    'ttest_welch_stat',
    n,
    {
      hazel: () => {
        const a = hazel.meanAndVariance(x);
        const b = hazel.meanAndVariance(shifted);
        return (a.mean - b.mean) / Math.sqrt(a.variance / x.length + b.variance / shifted.length);
      },
      simpleStatistics: () => welchStatistic(xArray, shiftedArray, ss.mean, ss.sampleVariance),
      jStat: () => welchStatistic(xArray, shiftedArray, jStat.mean, sampleVariance),
    },
    (result) => close(result, welch)
  );
  const welchVarianceX = baseline.variance / n;
  const welchVarianceY = ss.sampleVariance(shiftedArray) / n;
  const welchDf =
    (welchVarianceX + welchVarianceY) ** 2 /
    ((welchVarianceX ** 2 + welchVarianceY ** 2) / (n - 1));
  await record('ttest_welch', n, { hazel: () => hazel.ttestIndependent(x, shifted) }, (result) =>
    checkFields(
      result,
      {
        statistic: welch,
        degreesOfFreedom: welchDf,
        pValue: 2 * jStat.studentt.cdf(-Math.abs(welch), welchDf),
      },
      1e-7
    )
  );
  await record('pearson', n, { hazel: () => hazel.pearsonr(x, y) }, (result) =>
    close(result.statistic, correlation)
  );

  const features = xArray.map((value) => [value]);
  const response = x.map((value, i) => 2 + 0.5 * value + y[i] / 5);
  const { m: slope, b: intercept } = ss.linearRegression(
    xArray.map((value, i) => [value, response[i]])
  );
  await record('ols', n, { hazel: () => hazel.ols(features, response) }, ({ coefficients }) =>
    checkFields(coefficients, [intercept, slope])
  );

  const glmN = Math.min(n, 10_000);
  const glmFeatures = Array.from({ length: glmN }, (_, i) => [i % 2]);
  const glmResponse = Float64Array.from({ length: glmN }, (_, i) =>
    i % 2 === 0 ? Number(i % 8 === 0) : Number(i % 8 !== 1)
  );
  const logits = [0, 1].map((group) => {
    const responses = glmResponse.filter((_, i) => i % 2 === group);
    const p = hazel.mean(responses);
    return Math.log(p / (1 - p));
  });
  await record(
    'glm_binomial',
    glmN,
    {
      hazel: () => hazel.glm(glmFeatures, glmResponse, { family: 'binomial' }),
    },
    ({ coefficients }) => checkFields(coefficients, [logits[0], logits[1] - logits[0]])
  );

  const groups = [xArray, yArray, Array.from(shifted)];
  const f = jStat.anovafscore(groups);
  await record(
    'anova_one_way',
    n * groups.length,
    { hazel: () => hazel.anovaOneWay(groups) },
    (result) =>
      checkFields(
        result,
        {
          statistic: f,
          pValue: 1 - jStat.centralF.cdf(f, groups.length - 1, groups.length * (n - 1)),
        },
        1e-7
      ),
    { groupSize: n }
  );

  const rankInput = x.subarray(0, Math.min(n, 5000));
  const higherRanks = rankInput.map((value) => value + 3);
  await record(
    'mann_whitney_u',
    rankInput.length * 2,
    {
      hazel: () => hazel.mannWhitneyU(rankInput, higherRanks, { alternative: 'less' }),
    },
    ({ statistic, pValue }) => {
      close(statistic, 0, 0, 0);
      if (!(pValue >= 0 && pValue < 1e-6)) throw new Error(`Unexpected p-value: ${pValue}`);
    },
    { groupSize: rankInput.length }
  );

  const normality = shapiro.reduce((largest, row) =>
    row.values.length > largest.values.length ? row : largest
  );
  await record(
    'shapiro_wilk',
    normality.values.length,
    {
      hazel: () => hazel.shapiroWilk(normality.values),
    },
    (result) =>
      checkFields(
        result,
        {
          statistic: normality.statistic,
          pValue: normality.pValue,
        },
        1e-5
      )
  );

  const bootInput = x.subarray(0, Math.min(n, 1024));
  const nResamples = 199;
  const level = 0.95;
  const estimate = ss.mean(Array.from(bootInput));
  await record(
    'bootstrap_percentile',
    bootInput.length,
    {
      hazel: () => hazel.bootstrap(bootInput, hazel.mean, { nResamples, level, seed: 42 }),
    },
    (result) => {
      const distribution = Array.from(result.distribution);
      checkFields(result, {
        estimate,
        sampleSize: bootInput.length,
        standardError: ss.sampleStandardDeviation(distribution),
      });
      close(distribution.length, nResamples, 0, 0);
      const sorted = distribution.sort((a, b) => a - b);
      const quantile = (p: number): number => {
        const index = (nResamples - 1) * p;
        const lower = Math.floor(index);
        return sorted[lower] + (sorted[Math.ceil(index)] - sorted[lower]) * (index - lower);
      };
      checkFields(result.confidenceInterval, {
        low: quantile((1 - level) / 2),
        high: quantile(1 - (1 - level) / 2),
        level,
      });
    },
    { nResamples }
  );

  const csv = path.join(directory, 'stats.csv');
  fs.writeFileSync(csv, 'value\n' + xArray.join('\n') + '\n');
  const query = fromCsv(csv, { schema: { value: 'number' } });
  await record(
    'frame_describe',
    n,
    {
      hazel: () => describeFrame(query, 'value'),
      frameMaterialized: async () =>
        hazel.describe((await collectFrameColumns(query, ['value'])).value),
    },
    (result) => checkFields(result, rich)
  );

  const onlineExpected = { ...baseline, count: n, missingCount: 0, min: rich.min, max: rich.max };
  await record(
    'online_stats',
    n,
    {
      hazel: () => new hazel.OnlineStats().addAll(x).snapshot(),
    },
    (result) => checkFields(result, onlineExpected)
  );

  const partitions: hazel.OnlineStats[] = [];
  const partitionSize = Math.ceil(n / 16);
  for (let start = 0; start < n; start += partitionSize) {
    partitions.push(new hazel.OnlineStats().addAll(x.subarray(start, start + partitionSize)));
  }
  await record(
    'online_stats_merge',
    n,
    {
      hazel: () => {
        const stats = new hazel.OnlineStats();
        for (const partition of partitions) stats.merge(partition);
        return stats.snapshot();
      },
    },
    (result) => checkFields(result, onlineExpected),
    { partitions: partitions.length }
  );

  await record(
    'online_covariance',
    n,
    {
      hazel: () => {
        const stats = new hazel.OnlineCovariance();
        for (let i = 0; i < n; i++) stats.add(x[i], y[i]);
        return stats.snapshot();
      },
    },
    (result) => checkFields(result, { count: n, covariance, correlation })
  );

  return rows;
}

async function main(): Promise<void> {
  const n = Number(process.argv[2] ?? 5000);
  if (!Number.isSafeInteger(n) || n < 100)
    throw new Error('Expected an integer sample size of at least 100');
  console.log(`@hazeljs/stats benchmarks | n=${n} | ${repetitions} warm runs per workload`);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'hazel-stats-bench-'));
  let results;
  try {
    results = await benchmark(n, directory);
  } finally {
    await resetEngine();
    fs.rmSync(directory, { recursive: true, force: true });
  }

  console.table(
    results.map((row) => ({
      workload: row.op,
      n: row.n,
      ...Object.fromEntries(
        Object.entries(columns).map(([name, label]) => [
          `${label} ms`,
          row[`${name as Contender}MedianMs`]?.toFixed(3) ?? '—',
        ])
      ),
    }))
  );
  const report = {
    n,
    node: process.version,
    machine: os.cpus()[0]?.model ?? 'unknown',
    arch: os.arch(),
    measuredAt: new Date().toISOString(),
    protocol: 'warm-median-verified-after-timing',
    repetitions,
    results,
  };
  const outPath = path.join(__dirname, '..', 'results', 'latest.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n');
  console.log(`Wrote measured results to ${outPath}`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
