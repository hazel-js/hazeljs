# @hazeljs/stats benchmarks

Run from the HazelJS repository root with Node.js 20 or later.
`npm start` compiles the TypeScript runner to `dist/` before timing.

```bash
npm ci
npm run build -w @hazeljs/frame -w @hazeljs/numeric -w @hazeljs/stats
cd benchmarks/stats
npm ci
npm start              # 5,000 observations in each base sample
npm start -- 100000    # sample size used in results/latest.json
```

| Workloads                                                 | What is measured                                                                                                                              |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `mean_var`, `ttest_welch_stat`                            | The same mean/variance or Welch statistic calculation with Hazel, simple-statistics, and jStat                                                |
| `describe_rich`, `ttest_welch`, `pearson`                 | Full Stats result objects                                                                                                                     |
| `ols`, `glm_binomial`                                     | Regression fits, including coefficients and inference. The GLM uses up to 10,000 rows                                                         |
| `anova_one_way`, `mann_whitney_u`, `shapiro_wilk`         | Three-group ANOVA, a rank test with up to 5,000 observations per group, and the 60-observation SciPy reference case                           |
| `bootstrap_percentile`                                    | 199 seeded resamples of up to 1,024 observations per resample                                                                                 |
| `frame_describe`                                          | A warm CSV scan and full descriptive result through DuckDB pushdown or through Frame column materialization followed by JavaScript statistics |
| `online_stats`, `online_covariance`, `online_stats_merge` | Adding observations and taking a snapshot, covariance over aligned pairs, and merging precomputed partitions                                  |

Each workload gets a warm-up and nine timed runs. Setup and verification run
outside the timed interval. The Frame comparison includes scanning the same CSV
and materializing the final result on both paths. Regression, inference, and
streaming timings include the public API's returned result.

The run writes measured medians, workload sizes, and runtime metadata to
[`results/latest.json`](results/latest.json). Welch rows report the size per
sample. ANOVA and Mann–Whitney rows report the total across their groups.
Hazel uses `meanAndVariance()` for the two scalar comparisons to share the mean
calculation. The comparison libraries compute the same outputs with their individual APIs.
