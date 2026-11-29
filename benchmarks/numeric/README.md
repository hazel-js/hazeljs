# @hazeljs/numeric benchmarks

Warm-kernel timings vs math.js and ml-matrix. Answers are verified before a sample is kept.

`npm start` compiles the TypeScript runner to `dist/` before timing.

## Setup

```bash
npm ci
npm run build -w @hazeljs/numeric
cd benchmarks/numeric
npm ci
```

## Run

```bash
npm start           # 512×512
npm start -- 256
npm start -- 1024
```

## Protocol

1. Import libraries (not scored)
2. Build identical float64 inputs (not scored)
3. Warm-up once (not scored)
4. Median of repeated **compute** runs
5. Verify result

Output: console table + `results/latest.json`.

The suite covers vector addition, dot product, matrix multiplication, a
linear solve, and reduced SVD. The solve uses a diagonally dominant matrix of
order up to 128 and verifies every coefficient against the known solution.
The SVD uses a matrix of order up to 48 and checks the singular values and
reconstruction after timing.
