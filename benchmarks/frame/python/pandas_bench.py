#!/usr/bin/env python3
"""
pandas worker — one test per fresh process.

Scored metric (queryMs): high-res clock around read + query + result rows only.
Library import happens before the clock starts (warm / in-process reuse model).

  python pandas_bench.py <parquet> <test_name>
"""

import json
import sys
import time

import pandas as pd


def top5_stores(df):
    return (
        df[(df.status == "completed") & (df.currency == "SEK")]
        .groupby("storeId", as_index=False)["amountOre"]
        .sum()
        .rename(columns={"amountOre": "gross"})
        .sort_values(["gross", "storeId"], ascending=[False, True])
        .head(5)
    )


def currency_totals(df):
    return (
        df[df.status == "completed"]
        .groupby("currency", as_index=False)["amountOre"]
        .sum()
        .rename(columns={"amountOre": "gross"})
        .sort_values(["gross", "currency"], ascending=[False, True])
    )


def status_counts(df):
    return (
        df.groupby("status", as_index=False)
        .size()
        .rename(columns={"size": "n"})
        .sort_values("status")
    )


def pending_count(df):
    return pd.DataFrame({"count": [(df.status == "pending").sum()]})


def high_value_filter(df):
    return (
        df[(df.status == "completed") & (df.amountOre >= 40000)]
        .sort_values(["amountOre", "storeId"], ascending=[False, True])
        .head(10)[["storeId", "amountOre"]]
    )


TESTS = {
    "top5_stores": top5_stores,
    "currency_totals": currency_totals,
    "status_counts": status_counts,
    "pending_count": pending_count,
    "high_value_filter": high_value_filter,
}


def rows_from(name, frame):
    if name == "pending_count":
        return [{"count": int(frame.iloc[0]["count"])}]
    if name in ("top5_stores", "currency_totals"):
        key = "storeId" if "storeId" in frame.columns else "currency"
        return [
            {key: str(getattr(r, key)), "gross": int(r.gross)}
            for r in frame.itertuples(index=False)
        ]
    if name == "status_counts":
        return [
            {"status": str(r.status), "n": int(r.n)}
            for r in frame.itertuples(index=False)
        ]
    return [
        {"storeId": str(r.storeId), "amountOre": int(r.amountOre)}
        for r in frame.itertuples(index=False)
    ]


def main():
    path, name = sys.argv[1], sys.argv[2]
    if name not in TESTS:
        print(json.dumps({"error": f"unknown test {name}"}))
        sys.exit(2)

    # Touch pandas after import (not scored) — mirrors a process that already used the lib.
    pd.DataFrame({"x": [1]})

    t0 = time.perf_counter()
    df = pd.read_parquet(path)
    out = TESTS[name](df)
    rows = rows_from(name, out)
    query_ms = (time.perf_counter() - t0) * 1000
    print(json.dumps({"name": name, "queryMs": query_ms, "rows": rows}))


if __name__ == "__main__":
    main()
