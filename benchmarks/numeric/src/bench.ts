/**
 * Warm-kernel benchmark: @hazeljs/numeric vs mathjs / ml-matrix.
 *
 * Protocol (same for every side):
 *   1. Import libraries (not scored)
 *   2. Build identical float64 inputs (not scored)
 *   3. Warm-up once (not scored)
 *   4. Time pure compute + materialize answer
 *   5. Verify numeric result before accepting timing
 *
 *   npm start
 *   npm start -- 1024
 */

import { performance } from 'node:perf_hooks';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import * as numeric from '@hazeljs/numeric';
import * as math from 'mathjs';
import { Matrix, SingularValueDecomposition, solve as solveMatrix } from 'ml-matrix';

const N = Math.max(8, Number(process.argv[2] || 512));

type Timing = { median: number; min: number; samples: number[] };
type BenchmarkRow = [
  name: string,
  hazel: Timing,
  mathjs: Timing | null,
  mlMatrix: Timing | null,
  size?: number,
];

function seedMatrix(n: number, seed = 1): Float64Array {
  const data = new Float64Array(n * n);
  let s = seed >>> 0;
  for (let i = 0; i < data.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    data[i] = (s / 0xffffffff) * 2 - 1;
  }
  return data;
}

function median(xs: number[]): number {
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

function timeIt<T>(fn: () => T, reps = 7, verify: (result: T) => void = () => {}): Timing {
  const samples = [];
  for (let i = 0; i < reps; i++) {
    const t0 = performance.now();
    const out = fn();
    samples.push(performance.now() - t0);
    verify(out);
  }
  return { median: median(samples), min: Math.min(...samples), samples };
}

function main(): void {
  console.log(`\n@hazeljs/numeric warm benchmarks — matrix ${N}×${N}\n`);
  console.log(
    `Machine: ${os.cpus()[0]?.model ?? 'unknown'} | ${os.arch()} | Node ${process.version}`
  );
  console.log('Timing:  library imported; score = median of warm compute runs\n');

  const raw = seedMatrix(N, 42);
  const rawB = seedMatrix(N, 99);
  const vec = Float64Array.from({ length: N }, (_, i) => raw[i]);

  // Build inputs
  const hA = numeric.fromTypedArray(raw, { shape: [N, N], copy: true });
  const hB = numeric.fromTypedArray(rawB, { shape: [N, N], copy: true });
  const hV = numeric.fromTypedArray(vec, { shape: [N], copy: true });

  const mA = Matrix.from1DArray(N, N, Array.from(raw));
  const mB = Matrix.from1DArray(N, N, Array.from(rawB));

  const nestedA: number[][] = [];
  const nestedB: number[][] = [];
  for (let i = 0; i < N; i++) {
    nestedA.push(Array.from(raw.subarray(i * N, (i + 1) * N)));
    nestedB.push(Array.from(rawB.subarray(i * N, (i + 1) * N)));
  }

  // Warm-up
  void numeric.matmul(hA, hB).get(0, 0);
  void mA.mmul(mB).get(0, 0);
  void math.multiply(nestedA, nestedB);

  const rows: BenchmarkRow[] = [];

  // Vector add
  {
    const expect = Number(hV.get(0)) + Number(hV.get(0));
    const hz = timeIt(() => {
      const r = numeric.add(hV, hV);
      if (Number(r.get(0)) !== expect) throw new Error('hazel add mismatch');
      return r;
    });
    const mj = timeIt(() => {
      const r = math.add(Array.from(vec), Array.from(vec)) as number[];
      if (r[0] !== expect) throw new Error('mathjs add mismatch');
      return r;
    });
    rows.push(['vector_add', hz, mj, null]);
  }

  // Dot
  {
    const expect = Number(numeric.dot(hV, hV).get());
    const hz = timeIt(() => {
      const r = numeric.dot(hV, hV);
      if (Math.abs(Number(r.get()) - expect) > 1e-6) throw new Error('hazel dot mismatch');
      return r;
    });
    const mj = timeIt(() => {
      const r = math.dot(Array.from(vec), Array.from(vec));
      if (Math.abs(r - expect) > 1e-6) throw new Error('mathjs dot mismatch');
      return r;
    });
    rows.push(['dot', hz, mj, null]);
  }

  // Matmul
  {
    const expect = Number(numeric.matmul(hA, hB).get(0, 0));
    const hz = timeIt(
      () => {
        const r = numeric.matmul(hA, hB);
        if (Math.abs(Number(r.get(0, 0)) - expect) > 1e-6 * Math.max(1, Math.abs(expect))) {
          throw new Error('hazel matmul mismatch');
        }
        return r;
      },
      N >= 1024 ? 3 : 5
    );
    const ml = timeIt(
      () => {
        const r = mA.mmul(mB);
        if (Math.abs(r.get(0, 0) - expect) > 1e-6 * Math.max(1, Math.abs(expect))) {
          throw new Error('ml-matrix matmul mismatch');
        }
        return r;
      },
      N >= 1024 ? 3 : 5
    );
    const mj = timeIt(
      () => {
        const r = math.multiply(nestedA, nestedB) as number[][];
        if (Math.abs(r[0][0] - expect) > 1e-6 * Math.max(1, Math.abs(expect))) {
          throw new Error('mathjs matmul mismatch');
        }
        return r;
      },
      N >= 1024 ? 3 : 5
    );
    rows.push(['matmul', hz, mj, ml]);
  }

  // Solve a diagonally dominant system with a known solution of all ones.
  {
    const size = Math.min(N, 128);
    const coefficients = Array.from({ length: size }, (_, i) =>
      Array.from(raw.subarray(i * N, i * N + size), (value, j) => (i === j ? value + size : value))
    );
    const rhs = coefficients.map((row) => row.reduce((total, value) => total + value, 0));
    const a = numeric.array(coefficients);
    const b = numeric.array(rhs);
    const matrix = new Matrix(coefficients);
    const column = Matrix.columnVector(rhs);
    const checked = <T>(run: () => T, toVector: (result: T) => number[] | Float64Array): Timing => {
      const verify = (result: T): void => {
        const vector = toVector(result);
        if (vector.length !== size || !vector.every((value) => Math.abs(value - 1) <= 1e-10)) {
          throw new Error('solve mismatch');
        }
      };
      verify(run());
      return timeIt(run, 7, verify);
    };
    const hz = checked(
      () => numeric.solve(a, b),
      (result) => result.toTypedArray() as Float64Array
    );
    const mj = checked(
      () => math.lusolve(coefficients, rhs) as number[][],
      (result) => result.map(([value]) => value)
    );
    const ml = checked(
      () => solveMatrix(matrix, column),
      (result) => result.to1DArray()
    );
    rows.push(['solve', hz, mj, ml, size]);
  }

  {
    const size = Math.min(N, 48);
    const entries = Array.from({ length: size }, (_, i) =>
      Array.from(raw.subarray(i * N, i * N + size))
    );
    const a = numeric.array(entries);
    const matrix = new Matrix(entries);
    const mlSvd = () => new SingularValueDecomposition(matrix);
    const expected = mlSvd().diagonal;
    const verify = (
      values: number[] | Float64Array,
      getReconstructed: (i: number, j: number) => number
    ): void => {
      if (
        values.length !== size ||
        !values.every((value, i) => Math.abs(value - expected[i]) <= 1e-10)
      ) {
        throw new Error('SVD singular value mismatch');
      }
      for (let i = 0; i < size; i++) {
        for (let j = 0; j < size; j++) {
          if (!(Math.abs(getReconstructed(i, j) - entries[i][j]) <= 1e-10)) {
            throw new Error('SVD reconstruction mismatch');
          }
        }
      }
    };
    const checkHazel = ({ u, s, vt }: numeric.SVDResult): void => {
      const rebuilt = numeric.matmul(numeric.multiply(u, s), vt);
      verify(s.toTypedArray() as Float64Array, (i, j) => Number(rebuilt.get(i, j)));
    };
    const checkMl = (result: SingularValueDecomposition): void => {
      const rebuilt = result.leftSingularVectors
        .mmul(result.diagonalMatrix)
        .mmul(result.rightSingularVectors.transpose());
      verify(result.diagonal, (i, j) => rebuilt.get(i, j));
    };
    checkHazel(numeric.svd(a));
    checkMl(mlSvd());
    rows.push([
      'svd',
      timeIt(() => numeric.svd(a), 7, checkHazel),
      null,
      timeIt(mlSvd, 7, checkMl),
      size,
    ]);
  }

  console.log('| Op          | Hazel Numeric | math.js   | ml-matrix | Verified |');
  console.log('| ----------- | ------------: | --------: | --------: | -------- |');
  for (const [name, hz, mj, ml] of rows) {
    const f = (t: Timing | null): string => (t ? `${t.median.toFixed(2)} ms` : '—');
    console.log(
      `| ${name.padEnd(11)} | ${f(hz).padStart(13)} | ${f(mj).padStart(9)} | ${f(ml).padStart(9)} | ok       |`
    );
  }

  const outDir = path.join(__dirname, '..', 'results');
  fs.mkdirSync(outDir, { recursive: true });
  const payload = {
    machine: os.cpus()[0]?.model,
    arch: os.arch(),
    node: process.version,
    n: N,
    mode: 'warm',
    results: rows.map(([name, hz, mj, ml, size]) => ({
      op: name,
      ...(size !== undefined && { n: size }),
      hazelMedianMs: hz.median,
      mathjsMedianMs: mj?.median ?? null,
      mlMatrixMedianMs: ml?.median ?? null,
      verified: true,
    })),
  };
  fs.writeFileSync(path.join(outDir, 'latest.json'), JSON.stringify(payload, null, 2));
  console.log(`\nWrote results/latest.json`);
  console.log('Numbers are measured medians (warm). No estimates.\n');
}

main();
