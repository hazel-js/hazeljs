# HazelFrame benchmark (smoke)

Generated: 2026-11-25T16:50:35.256Z

Hardware: Apple M3 Max | arm64 | 16 CPUs | Node v23.10.0

|   Size | Contender                 | Workload     | Median ms | Peak RSS (MB) | Verified | Status |
| -----: | ------------------------- | ------------ | --------: | ------------: | -------- | ------ |
| 100000 | hazelframe                | top5         |       3.4 |         473.8 | 3/3      | ok     |
| 100000 | arquero                   | top5         |      77.0 |         485.6 | 3/3      | ok     |
| 100000 | pandas                    | top5         |     322.7 |         133.1 | 3/3      | ok     |
| 100000 | duckdb-direct             | top5         |      11.3 |         489.6 | 3/3      | ok     |
| 100000 | duckdb-store-day          | store-by-day |      59.8 |             — | 1/1      | ok     |
| 100000 | hazelframe-records        | top5         |      65.6 |         599.9 | 1/1      | ok     |
| 100000 | hazelframe-records-ingest | ingest       |       0.1 |         599.9 | 1/1      | ok     |

## Speed ratios (vs duckdb-direct, verified only)

- size 100000 hazelframe: 0.30× duckdb-direct
- size 100000 arquero: 6.84× duckdb-direct
- size 100000 pandas: 28.66× duckdb-direct
- size 100000 duckdb-direct: 1.00× duckdb-direct
- size 100000 duckdb-store-day: 5.31× duckdb-direct
- size 100000 hazelframe-records: 5.83× duckdb-direct
- size 100000 hazelframe-records-ingest: 0.01× duckdb-direct
