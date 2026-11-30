# HazelFrame benchmark (full)

Generated: 2026-11-25T16:51:45.662Z

Hardware: Apple M3 Max | arm64 | 16 CPUs | Node v23.10.0

|     Size | Contender                 | Workload     | Median ms | Peak RSS (MB) | Verified | Status |
| -------: | ------------------------- | ------------ | --------: | ------------: | -------- | ------ |
|   100000 | hazelframe                | top5         |       3.5 |         527.3 | 5/5      | ok     |
|   100000 | arquero                   | top5         |      73.8 |         563.7 | 5/5      | ok     |
|   100000 | pandas                    | top5         |     320.7 |         133.2 | 5/5      | ok     |
|   100000 | duckdb-direct             | top5         |      11.0 |         528.4 | 5/5      | ok     |
|   100000 | duckdb-store-day          | store-by-day |      62.5 |             — | 1/1      | ok     |
|   100000 | hazelframe-records        | top5         |      63.8 |         681.3 | 1/1      | ok     |
|   100000 | hazelframe-records-ingest | ingest       |       0.2 |         681.3 | 1/1      | ok     |
|  1000000 | hazelframe                | top5         |       4.6 |        1218.4 | 5/5      | ok     |
|  1000000 | arquero                   | top5         |     644.7 |        1254.5 | 5/5      | ok     |
|  1000000 | pandas                    | top5         |     367.2 |         304.2 | 5/5      | ok     |
|  1000000 | duckdb-direct             | top5         |      12.6 |        1219.2 | 5/5      | ok     |
|  1000000 | duckdb-store-day          | store-by-day |     470.7 |             — | 1/1      | ok     |
| 10000000 | hazelframe                | top5         |      18.2 |        5759.6 | 5/5      | ok     |
| 10000000 | arquero                   | top5         |    7995.0 |        6039.1 | 5/5      | ok     |
| 10000000 | pandas                    | top5         |     875.3 |        1748.2 | 5/5      | ok     |
| 10000000 | duckdb-direct             | top5         |      42.2 |        5940.7 | 5/5      | ok     |
| 10000000 | duckdb-store-day          | store-by-day |    5479.0 |             — | 1/1      | ok     |

## Speed ratios (vs duckdb-direct, verified only)

- size 100000 hazelframe: 0.31× duckdb-direct
- size 100000 arquero: 6.69× duckdb-direct
- size 100000 pandas: 29.05× duckdb-direct
- size 100000 duckdb-direct: 1.00× duckdb-direct
- size 100000 duckdb-store-day: 5.66× duckdb-direct
- size 100000 hazelframe-records: 5.78× duckdb-direct
- size 100000 hazelframe-records-ingest: 0.01× duckdb-direct
- size 1000000 hazelframe: 0.37× duckdb-direct
- size 1000000 arquero: 51.37× duckdb-direct
- size 1000000 pandas: 29.25× duckdb-direct
- size 1000000 duckdb-direct: 1.00× duckdb-direct
- size 1000000 duckdb-store-day: 37.50× duckdb-direct
- size 10000000 hazelframe: 0.43× duckdb-direct
- size 10000000 arquero: 189.44× duckdb-direct
- size 10000000 pandas: 20.74× duckdb-direct
- size 10000000 duckdb-direct: 1.00× duckdb-direct
- size 10000000 duckdb-store-day: 129.82× duckdb-direct
