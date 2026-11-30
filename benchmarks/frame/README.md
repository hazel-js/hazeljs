# HazelFrame vs SDA vs pandas vs danfo.js

Same five queries. Same data. Results must match.

## Setup (once)

```bash
cd benchmarks/frame
npm install
python3 -m venv .venv && .venv/bin/pip install pandas pyarrow
```

## Run

```bash
npm start              # 100k rows
npm start -- 1000000
npm start -- 10000000
```

The npm command compiles the runner and its TypeScript workers to `dist/`
before timing starts.

## Student grades example

From `benchmarks/frame`, run:

```bash
npm run example:students
```

[The example](src/students.ts) reads [10,000 fictional students](fixtures/students.csv)
with `fromCsv` and an explicit schema. It demonstrates four queries.

- Preview the first and last five students by ID with `head(5)` and `tail(5)`.
- Rank the top three exam scores with `select`, `sortBy`, `thenBy`, and `head(3)`.
  Student ID breaks score ties.
- Compute class averages using `groupBy`, `sum`, and `count`.
- Use `filter` and `head(10)` to display up to ten students with the lowest
  scores below 75.

### TypeScript notebook

```bash
npm run notebook:ui
```

Open the local URL printed in the terminal to edit and run the
[student notebook](students.hnb.json) in your browser. Each cell uses the same
10,000-student CSV. Change `reviewThreshold` in the last cell and run it to
compare cutoffs.

For the terminal version, run:

```bash
npm run notebook:students
```

The Node.js prompt lists the five cells defined in [students.ts](src/students.ts).
Enter a cell number to run or rerun it, `all` to run every cell, `list` to see
the menu again, or `exit` to quit. Edit the TypeScript and restart the notebook
to try a different query or review threshold. The standalone example runs the
same cells in order.

## Timing model (justifiable)

### Primary (scored table): warm query

Each side still runs in a **fresh process** (isolation + correct answers), but the
**scored clock starts after the library is imported**:

**read file → run query → build result rows**

Import and native engine/lib init run **before** the clock (tiny warm touch), then
the same `queryMs` boundary for HazelFrame, SDA, pandas, and danfo.js.

That matches **in-process reuse** (server or agent tool that already loaded the
stack) and is where HazelFrame’s single compiled SQL path shows vs SDA’s heavier
wrapper / table rewrites.

### Secondary: cold one-shot

The parent also records wall-clock **spawn → exit** (boot + import + query) and
prints one sample. Cold times for HazelFrame and SDA are often close: both pay
**Node + DuckDB native load**, which dominates a one-shot CLI invoke. Do not use
cold alone to claim a large HF-vs-SDA engine gap.

| Side       | Child command                   | Read     | Engine                                  |
| ---------- | ------------------------------- | -------- | --------------------------------------- |
| HazelFrame | `node dist/hazel_worker.js`     | Parquet  | DuckDB                                  |
| SDA        | `node dist/sda_worker.js`       | Parquet  | DuckDB (`@nshiab/simple-data-analysis`) |
| pandas     | `python python/pandas_bench.py` | Parquet  | pandas / pyarrow                        |
| danfo.js   | `node dist/danfo_worker.js`     | twin CSV | JS in-memory                            |

danfojs-node has no Parquet reader, so it uses the twin CSV (identical rows). The other three read Parquet.

Warm-up runs touch the OS page cache before scored runs; they are not scored.

## Tests

1. `top5_stores`
2. `currency_totals`
3. `status_counts`
4. `pending_count`
5. `high_value_filter`
