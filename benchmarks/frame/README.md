# HazelFrame benchmarks

Correctness-checked comparison of:

- **hazelframe** — `@hazeljs/frame` (DuckDB Neo)
- **duckdb-direct** — same `@duckdb/node-api` binding without the wrapper
- **arquero** — idiomatic table pipeline (Parquet decoded via DuckDB → JS)
- **pandas** — idiomatic vectorized Python (venv)

## Commands (Apple Silicon)

```bash
cd benchmarks/frame
npm install
python3 -m venv .venv && .venv/bin/pip install pandas pyarrow

# Smoke (100k)
npm run generate:smoke
npm run bench:smoke

# Full matrix (100k / 1M / 10M)
npm run generate
npm run bench:full
```

## Notes

- Fixtures use seed `0x5eedf00d`, realistic store skew, mixed currencies/statuses, nullable measures, UTC timestamps, deterministic ties.
- Expected top-5 results are computed independently at generation time and verified before timing ratios.
- Peak RSS uses Node `process.memoryUsage().rss` (**bytes** on macOS) and Python `resource.ru_maxrss` (bytes on darwin; ×1024 on Linux).
- In-process warm shared DuckDB instances can make wrapper timings look faster than a cold direct baseline; treat ratios as directional and prefer fresh-process methodology for publication numbers.
- Generated data under `data/` is gitignored.
