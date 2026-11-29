#!/usr/bin/env python3
"""Regenerate the Phase 2 test fixtures using SciPy and statsmodels."""

import json
from pathlib import Path

import numpy as np
import scipy
from scipy import stats
import statsmodels
import statsmodels.api as sm


def regression_fixture(features, response, family=None, intercept=True):
    design = sm.add_constant(features) if intercept else features
    model = sm.OLS(response, design) if family is None else sm.GLM(response, design, family=family)
    fit = model.fit()
    result = {
        "features": features,
        "response": response,
        "intercept": intercept,
        "coefficients": fit.params.tolist(),
        "standardErrors": fit.bse.tolist(),
        "pValues": fit.pvalues.tolist(),
        "fittedValues": fit.fittedvalues.tolist(),
    }
    if family is None:
        result.update(
            residualVariance=fit.mse_resid,
            rSquared=fit.rsquared,
            adjustedRSquared=fit.rsquared_adj,
        )
    else:
        result["deviance"] = fit.deviance
    return result


def main():
    features = [[i, j] for i, j in zip(
        range(-4, 5), [0.5, -1.2, 0.2, 0.7, -1.0, 2.3, -0.9, 1.2, 1.8]
    )]
    anova_groups = [[1, 3, 2, 4], [4, 4, 5], [7, 6, 7, 9, 6]]
    anova = stats.f_oneway(*anova_groups)
    ranks_x, ranks_y = [1, 2, 3, 4, 4, 6, 6, 7], [2, 3, 4, 5, 5, 8, 9, 10, 11]
    ranks = []
    for alternative in ["two-sided", "greater", "less"]:
        for continuity in [True, False]:
            fit = stats.mannwhitneyu(
                ranks_x, ranks_y, alternative=alternative,
                use_continuity=continuity, method="asymptotic"
            )
            ranks.append(dict(alternative=alternative, continuity=continuity,
                              statistic=fit.statistic, pValue=fit.pvalue))
    shapiro = []
    for values in [[1, 4, 5], [0, 1, 1, 15], [1, 2, 2, 3, 9],
                   [-4, -1, 0, 1, 2, 3, 5, 10], np.log1p(np.arange(24)).tolist(),
                   np.random.default_rng(90).standard_normal(60).tolist()]:
        fit = stats.shapiro(values)
        shapiro.append(dict(values=values, statistic=fit.statistic, pValue=fit.pvalue))
    # Use all ordered sample pairs, each once, to compare the interval formulas
    # independently of the TypeScript and Python random generators.
    resamples = np.array([[2, 2], [2, 6], [6, 2], [6, 6]])
    def squared_mean(sample, axis):
        return np.mean(sample, axis=axis) ** 2

    bootstrap_stats = squared_mean(resamples, axis=1)
    # Reuse the result container that SciPy exposes through its return value.
    previous = stats.bootstrap(([2, 6],), squared_mean, n_resamples=4, method="percentile", rng=1)
    previous.bootstrap_distribution = bootstrap_stats
    bootstrap = {}
    for method in ["percentile", "basic"]:
        result = stats.bootstrap(
            ([2, 6],), squared_mean, confidence_level=0.5, method=method,
            n_resamples=0, bootstrap_result=previous
        )
        bootstrap[method] = {
            "low": result.confidence_interval.low,
            "high": result.confidence_interval.high,
            "standardError": result.standard_error
        }

    fixtures = {
        "_meta": {"scipy": scipy.__version__, "statsmodels": statsmodels.__version__},
        "ols": [
            regression_fixture(features, [2, 3, 5, 1, 7, 7, 10, 8, 14]),
            regression_fixture(features, [2, 3, 5, 1, 7, 7, 10, 8, 14], intercept=False),
        ],
        "glm": {
            "binomial": regression_fixture(features, [0, 0, 1, 0, 1, 0, 1, 1, 0], sm.families.Binomial()),
            "poisson": regression_fixture(features, [0, 1, 1, 2, 0, 4, 4, 5, 9], sm.families.Poisson()),
        },
        "anova": dict(groups=anova_groups, statistic=anova.statistic, pValue=anova.pvalue),
        "mannWhitney": dict(x=ranks_x, y=ranks_y, cases=ranks),
        "shapiro": shapiro,
        "bootstrap": bootstrap,
    }
    fixture = Path(__file__).resolve().parents[1] / "src" / "__fixtures__" / "phase_two_reference.json"
    fixture.write_text(json.dumps(fixtures, indent=2, allow_nan=False) + "\n")


if __name__ == "__main__":
    main()
