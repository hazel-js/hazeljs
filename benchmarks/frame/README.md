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

| Side | Child command | Read | Engine |
| --- | --- | --- | --- |
| HazelFrame | `node src/hazel_worker.js` | Parquet | DuckDB |
| SDA | `node src/sda_worker.js` | Parquet | DuckDB (`@nshiab/simple-data-analysis`) |
| pandas | `python python/pandas_bench.py` | Parquet | pandas / pyarrow |
| danfo.js | `node src/danfo_worker.js` | twin CSV | JS in-memory |

danfojs-node has no Parquet reader, so it uses the twin CSV (identical rows). The other three read Parquet.

Warm-up runs touch the OS page cache before scored runs; they are not scored.

## Tests

1. `top5_stores`  
2. `currency_totals`  
3. `status_counts`  
4. `pending_count`  
5. `high_value_filter`  
