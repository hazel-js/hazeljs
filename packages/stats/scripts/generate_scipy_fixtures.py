#!/usr/bin/env python3
"""
Dev-only script to regenerate SciPy reference fixtures.
Not used at runtime and not required for CI (committed JSON is the source of truth).

Usage:
  python3 scripts/generate_scipy_fixtures.py
"""

from __future__ import annotations

import json
from pathlib import Path

try:
    import numpy as np
    from scipy import stats
except ImportError as e:
    raise SystemExit("Install numpy+scipy to regenerate fixtures") from e


def main() -> None:
    a = [1, 2, 3, 4, 5]
    b = [2, 3, 4, 5, 7]
    tw = stats.ttest_ind(a, b, equal_var=False)
    pr = stats.pearsonr([1, 2, 3, 4, 5], [2, 4, 6, 8, 10])
    # Wilson via statsmodels-like manual or proportion_confint if available
    # Use formula matching our implementation for cross-check
    fixtures = {
        "_meta": {
            "source": f"SciPy {getattr(__import__('scipy'), '__version__', '?')}",
            "note": "Generated offline; Python is not a runtime dependency",
        },
        "erf": [
            {"x": 0, "y": float(stats.norm.cdf(0) * 2 - 1)},  # erf via Φ
            {"x": 1, "y": float(__import__("scipy").special.erf(1))},
            {"x": -0.5, "y": float(__import__("scipy").special.erf(-0.5))},
        ],
        "normal": {
            "cdf": [
                {"x": 0, "loc": 0, "scale": 1, "y": float(stats.norm.cdf(0))},
                {"x": 1.96, "loc": 0, "scale": 1, "y": float(stats.norm.cdf(1.96))},
                {"x": -1, "loc": 0, "scale": 1, "y": float(stats.norm.cdf(-1))},
            ],
            "ppf": [
                {"p": 0.975, "loc": 0, "scale": 1, "y": float(stats.norm.ppf(0.975))},
                {"p": 0.5, "loc": 0, "scale": 1, "y": float(stats.norm.ppf(0.5))},
            ],
        },
        "studentt": {
            "cdf": [
                {"x": 0, "df": 10, "y": float(stats.t.cdf(0, 10))},
                {"x": 2.228, "df": 10, "y": float(stats.t.cdf(2.228, 10))},
            ]
        },
        "chi2": {
            "cdf": [
                {"x": 3.841, "df": 1, "y": float(stats.chi2.cdf(3.841, 1))},
                {"x": 5.991, "df": 2, "y": float(stats.chi2.cdf(5.991, 2))},
            ]
        },
        "ttest_ind_welch": {
            "a": a,
            "b": b,
            "statistic": float(tw.statistic),
            "pvalue": float(tw.pvalue),
        },
        "pearson": {
            "x": [1, 2, 3, 4, 5],
            "y": [2, 4, 6, 8, 10],
            "r": float(pr.statistic),
            "pvalue": float(pr.pvalue),
        },
        "describe": {
            "x": a,
            "mean": float(np.mean(a)),
            "variance_ddof1": float(np.var(a, ddof=1)),
            "std_ddof1": float(np.std(a, ddof=1)),
            "median": float(np.median(a)),
        },
    }

    out = Path(__file__).resolve().parents[1] / "src" / "__fixtures__" / "scipy_reference.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(fixtures, indent=2) + "\n")
    print(f"Wrote {out}")


if __name__ == "__main__":
    main()
