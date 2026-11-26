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

Every scored run is a **fresh process** on each side:

| Side | Process | Read | Engine |
| --- | --- | --- | --- |
| HazelFrame | new Node (`src/hazel_worker.ts`) | Parquet | DuckDB |
| SDA | new Node (`src/sda_worker.ts`) | Parquet | DuckDB (`@nshiab/simple-data-analysis`) |
| pandas | new Python (`python/pandas_bench.py`) | Parquet | pandas / pyarrow |
| danfo.js | new Node (`src/danfo_worker.ts`) | twin CSV | JS in-memory |

Each number includes: **boot → import → read → query**.

danfojs-node has no Parquet reader, so it uses the twin CSV generated alongside the Parquet file (identical rows). The other three read Parquet.

SDA is the closest TypeScript peer: same DuckDB engine class, different fluent API. That column shows API/wrapper overhead vs HazelFrame, not a different engine.

## Tests

1. `top5_stores`  
2. `currency_totals`  
3. `status_counts`  
4. `pending_count`  
5. `high_value_filter`  
