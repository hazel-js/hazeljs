# @hazeljs/stats

Statistical computing for TypeScript, from descriptive summaries and inference to regression and streaming analysis.

[![npm version](https://img.shields.io/npm/v/@hazeljs/stats.svg)](https://www.npmjs.com/package/@hazeljs/stats)
[![npm downloads](https://img.shields.io/npm/dm/@hazeljs/stats)](https://www.npmjs.com/package/@hazeljs/stats)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://www.apache.org/licenses/LICENSE-2.0)

## Features

- **Descriptive statistics and distributions** – Summarize samples and evaluate densities, probabilities, and quantiles.
- **Inference** – Run hypothesis tests and calculate correlation, confidence intervals, and effect sizes.
- **Regression and resampling** – Fit OLS and generalized linear models or estimate intervals with seeded bootstrap.
- **Frame integration** – Compute descriptive summaries in DuckDB or collect aligned numeric columns for analysis.
- **Streaming statistics** – Accumulate and merge summaries and covariance in fixed memory.
- **SciPy-style entry points** – Use familiar names such as `ttest_ind`, `rankdata`, and `zscore`.

## Installation

```bash
npm install @hazeljs/stats
```

Requires **Node.js 20 or later**. Stats installs [`@hazeljs/numeric`](https://hazeljs.ai/docs/packages/numeric) as a runtime dependency. Install Numeric directly when your application imports it.

## Quick Start

```ts
import {
  describe,
  tests,
  distributions,
  correlation,
  confidence,
  effectSize,
} from '@hazeljs/stats';

const summary = describe([1, 2, 3, 4, 5], { ddof: 1 });
const t = tests.ttestIndependent([1, 2, 3], [2, 3, 5]); // Welch by default
const r = correlation.pearson([1, 2, 3], [2, 4, 5]);
const ci = confidence.mean([1, 2, 3, 4, 5]);
const d = effectSize.cohensD([1, 2, 3], [4, 5, 6]);
const p = distributions.normal.cdf(1.96);
```

## Inputs and `nanPolicy`

Accepted inputs: `number[] | Float64Array | Float32Array | NDArray`.

```ts
describe([1, NaN, 3], { nanPolicy: 'omit' }); // default
describe([1, NaN, 3], { nanPolicy: 'raise' }); // throws
describe([1, NaN, 3], { nanPolicy: 'propagate' }); // NaN results
```

## Distributions

Object API: `pdf` / `logPdf` (or `pmf` / `logPmf`), `cdf`, `sf`, `ppf`, `mean`, `variance`, `sample`.

| Family                                                            | Notes      |
| ----------------------------------------------------------------- | ---------- |
| `normal`, `studentt`, `chi2`, `f`, `gamma`, `beta`, `exponential` | Continuous |
| `binomial`, `poisson`                                             | Discrete   |

Gamma / exponential use **scale** parameterization (`rate = 1/scale`). Exponential is `gamma(shape=1)`.

```ts
distributions.normal.sample(0, 1, { size: 100, seed: 42 });
```

## Hypothesis Tests

Results are `StatisticalTestResult` with `statistic`, `pValue`, `rejectNull`, optional CI / effect size, `assumptions`, and `warnings`.

- `tests.ttestOneSample`, `tests.ttestIndependent` (**Welch default**; set `equalVariance: true` for pooled), `tests.ttestPaired`
- `tests.proportionOne`, `tests.proportionTwo`
- `tests.chiSquareIndependence`, `tests.chiSquareGoodnessOfFit`
- `tests.anovaOneWay(groups)` compares means under equal group variances and returns eta squared.
- `tests.mannWhitneyU(x, y)` uses a tie-corrected normal approximation with optional one-sided alternatives and continuity correction.
- `tests.shapiroWilk(x)` tests normality. Its p-value is exact for three observations and approximate for larger samples, with a warning above 5,000. [SciPy Shapiro–Wilk documentation](https://docs.scipy.org/doc/scipy/reference/generated/scipy.stats.shapiro.html)

Variance / SEM in `describe` use explicit `ddof` (default **1** = sample). Quantiles use linear (Hyndman–Fan type 7) interpolation.

Use `meanAndVariance(values, ddof?)` when you need both values from a
`Float64Array`. It computes the mean once and defaults to sample variance.

## Regression

```ts
import { regression } from '@hazeljs/stats';

const x = [[0], [1], [2], [3], [4], [5]];
const linear = regression.ols(x, [1, 2, 2, 4, 5, 7]);
const logistic = regression.glm(x, [0, 0, 1, 0, 1, 1], { family: 'binomial' });
```

Pass one feature row per response as nested arrays or a 2-D `NDArray`. An intercept is
included by default and appears first in the coefficients. Set `intercept: false`
to supply your own design. Regression rejects nonfinite values by default.
With `nanPolicy: 'omit'`, an entire row is dropped and the fitted values and
residuals follow the order of the retained rows. Models require positive residual
degrees of freedom and a full-rank design.

GLM families are Gaussian with the identity link, binomial with the logit link for
0/1 outcomes, and Poisson with the log link for nonnegative counts. Binomial and
Poisson fits use iteratively reweighted least squares. Regression returns coefficient
standard errors and two-sided p-values. A nonconvergent GLM raises `NumericalError`.

## Bootstrap

```ts
import { bootstrap, mean } from '@hazeljs/stats';

const estimate = bootstrap([1, 2, 4, 7, 9], mean, {
  method: 'percentile',
  level: 0.95,
  nResamples: 2_000,
  seed: 42,
});
```

Bootstrap draws one sample with replacement per replicate and evaluates the supplied
scalar statistic. It supports percentile and basic intervals, and returns the original
estimate, standard error, interval, and distribution of resampled statistics in draw order.
Supply a seed or a Numeric random generator for reproducible results.

## Frame Queries

Install `@hazeljs/frame` alongside Stats to use the optional `@hazeljs/stats/frame` entry point.

```ts
import { frame } from '@hazeljs/frame';
import { tests } from '@hazeljs/stats';
import { collectFrameColumns, describeFrame } from '@hazeljs/stats/frame';

const readings = frame([
  { id: 1, enabled: true, before: 12, after: 10 },
  { id: 2, enabled: true, before: 15, after: 12 },
  { id: 3, enabled: false, before: 10, after: 10 },
])
  .filter('enabled', 'eq', true)
  .sortBy('id');

const summary = await describeFrame(readings, 'after', { ddof: 1 });
const { before, after } = await collectFrameColumns(readings, ['before', 'after']);
const paired = tests.ttestPaired(before, after);
```

`describeFrame` computes the descriptive aggregates in DuckDB after applying the query and
returns the same fields as `describe`. SQL `NULL`, `NaN`, and infinities follow
`nanPolicy`. The default `omit` counts only finite observations. Use Frame's `.limit()`
to summarize a subset of rows.

`collectFrameColumns` transfers the selected columns as aligned `Float64Array` values,
with one position per result row and `NaN` for SQL `NULL`. Use `.sortBy()` when the
row order matters. Both adapters accept columns declared as `number`. For CSV and
Parquet, supply a schema declaring the columns you want to analyze.

## Streaming Statistics

```ts
import { OnlineCovariance, OnlineStats } from '@hazeljs/stats';

const totals = new OnlineStats().addAll([12, 15, 10]);
totals.merge(new OnlineStats().addAll([11, 17]));
const { count, mean, variance } = totals.snapshot();

const paired = new OnlineCovariance();
paired.add(12, 10).add(15, 12).add(10, 9);
const { covariance, correlation } = paired.snapshot();
```

`OnlineStats` tracks the mean, variance, standard deviation, standard error, and
range with fixed memory. `OnlineCovariance` tracks the means, variances,
covariance, and Pearson correlation of aligned pairs. Use `add()` inside a
`for await...of` loop to consume an async stream. `addAll()` accepts a synchronous
iterable, and `OnlineStats.addAll()` also accepts a Numeric `NDArray`.

Merge accumulators that use the same `nanPolicy`. Snapshots report finite
`count` and nonfinite `missingCount` separately. The default `omit` policy
excludes missing observations or pairs, `raise` rejects them, and `propagate`
reports `NaN` statistics until `reset()`. Batch updates are atomic.

`snapshot()` uses sample variance and covariance by default. Pass `snapshot(0)`
for population estimates, or another nonnegative integer for the degrees of freedom
adjustment. Undefined estimates are `NaN`. An update throws `NumericalError` if
the observation count or an accumulated moment exceeds the numeric range.
The accumulators use pairwise central moment updates. [Pébay, SAND2008-6212](https://www.osti.gov/servlets/purl/1028931/)

## SciPy Migration

The package root and `stats` namespace expose SciPy-style entry points. They
use HazelJS option objects and return HazelJS results, with one sample per
input. A Numeric array is flattened in row-major order.

```ts
import { stats } from '@hazeljs/stats';

const a = [2, 4, 6, 8];
const b = [4, 7, 9, 12];
const pooled = stats.ttest_ind(a, b);
const welch = stats.ttest_ind(a, b, { equalVariance: false });
const ranks = stats.rankdata([3, 1, 1, 2]); // Float64Array [4, 1.5, 1.5, 3]
const scaled = stats.zscore(a);
```

`ttest_ind` uses pooled variance by default, matching the SciPy function name.
`tests.ttestIndependent` continues to default to Welch. The new SciPy-style test
wrappers and descriptive helpers default to `nanPolicy: 'propagate'`.
Use `nanPolicy: 'omit'` where supported. `rankdata` and `zscore` preserve missing
positions as NaN under `omit`. Stats treats all nonfinite values as missing.
`mannwhitneyu` uses the asymptotic approximation. Use `tests.anovaOneWay` to
pass inference options for ANOVA.

| SciPy                                                         | @hazeljs/stats                                          |
| ------------------------------------------------------------- | ------------------------------------------------------- |
| `scipy.stats.describe`                                        | `describe(x, { ddof })` (richer fields; API differs)    |
| `scipy.stats.ttest_ind(..., equal_var=False)`                 | `tests.ttestIndependent(a, b)` (Welch default)          |
| `scipy.stats.ttest_ind(..., equal_var=True)`                  | `tests.ttestIndependent(a, b, { equalVariance: true })` |
| `scipy.stats.ttest_1samp` / `ttest_rel`                       | `tests.ttestOneSample` / `tests.ttestPaired`            |
| `scipy.stats.pearsonr` / `spearmanr`                          | `correlation.pearson` / `correlation.spearman`          |
| `scipy.stats.norm` / `t` / `chi2` / …                         | `distributions.normal` / `studentt` / `chi2` / …        |
| `scipy.stats.norm.ppf`                                        | `distributions.normal.ppf`                              |
| `scipy.stats.f_oneway(*groups)`                               | `tests.anovaOneWay(groups)`                             |
| `scipy.stats.mannwhitneyu(..., method='asymptotic')`          | `tests.mannWhitneyU(x, y)`                              |
| `scipy.stats.shapiro`                                         | `tests.shapiroWilk(x)`                                  |
| `scipy.stats.bootstrap((x,), statistic, method='percentile')` | `bootstrap(x, statistic)`                               |

Other familiar entry points include `ttest_1samp(x, popmean)`, `ttest_rel(a, b)`,
`f_oneway(...groups)`, `chi2_contingency(table)`, `mannwhitneyu(x, y)`,
`shapiro(x)`, `norm`, and `t`. Descriptive helpers include `sem`, `zscore`,
`rankdata`, `iqr`, and `median_abs_deviation`. Standard error defaults to
`ddof: 1`, while z-scores default to `ddof: 0`.

The test suite uses committed SciPy and statsmodels JSON reference fixtures in
`src/__fixtures__/`. To regenerate the Phase 2 fixtures, run
`python3 scripts/generate_phase_two_fixtures.py` from the package directory with
SciPy and statsmodels installed. The TypeScript test suite runs directly from the JSON.

## Benchmarks

The [Stats benchmark suite](https://github.com/hazel-js/hazeljs/tree/main/benchmarks/stats) covers batch statistics,
regression, inference, resampling, Frame pushdown, and streaming.

## Phase roadmap

| Phase                | Scope                                                           |
| -------------------- | --------------------------------------------------------------- |
| 1                    | Describe, distributions, core inference, CIs, effect sizes      |
| 2                    | OLS/GLM, one-way ANOVA, Mann–Whitney U, Shapiro–Wilk, bootstrap |
| 3                    | Frame column extraction and descriptive-statistics pushdown     |
| **4 (this package)** | Streaming OnlineStats and OnlineCovariance                      |
| 4+                   | Bayesian, survival, experiment APIs                             |

## License

Apache-2.0

## Links

- [Documentation](https://hazeljs.ai/docs/packages/stats)
- [GitHub](https://github.com/hazel-js/hazeljs)
- [Issues](https://github.com/hazel-js/hazeljs/issues)
- [Homepage](https://hazeljs.ai)
- [Benchmark results](https://hazeljs.ai/compare/stats-performance)
