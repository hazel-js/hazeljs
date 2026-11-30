# Changelog

## 2.2.0

### Performance

- Share sample summaries across mean and variance, t-tests, and effect sizes.
- Reuse sorted values for median absolute deviation and compute higher moments together in `describe()`.

### Added

- Descriptive statistics, core distributions, t-tests, proportion tests, chi-square,
  correlation, confidence intervals, and effect sizes.
- OLS and Gaussian, binomial, and Poisson generalized linear models.
- One-way ANOVA, tie-corrected Mann–Whitney U, and Shapiro–Wilk tests.
- Seeded one-sample bootstrap with percentile and basic confidence intervals.
- Optional Frame adapters for aligned numeric columns and DuckDB-backed descriptive summaries.
- Mergeable streaming accumulators for descriptive statistics, covariance, and Pearson correlation.
- SciPy-style t-tests, ANOVA, chi-square, normality and rank-test entry points, plus standard error, z-scores, ranks, IQR, and scaled median absolute deviation.

### Fixed

- Pearson and Spearman handle undefined inference and perfect correlations.
- Student-t inference preserves small tails, respects the chosen alternative for zero-variance data,
  and propagates nonfinite observations when requested.
