#!/usr/bin/env python3
"""Idiomatic pandas top-5 store report for HazelFrame benchmarks."""
import json
import resource
import sys

def main() -> None:
    parquet = sys.argv[1]
    try:
        import pandas as pd
    except ImportError as e:
        print(json.dumps({"error": f"pandas not installed: {e}"}))
        sys.exit(2)

    df = pd.read_parquet(parquet)
    filtered = df[(df["status"] == "completed") & (df["currency"] == "SEK")]
    grouped = (
        filtered.groupby("storeId", as_index=False)["amountOre"]
        .sum()
        .rename(columns={"amountOre": "gross"})
    )
    top = grouped.sort_values(["gross", "storeId"], ascending=[False, True]).head(5)
    rows = [
        {"storeId": str(r.storeId), "gross": int(r.gross) if pd.notna(r.gross) else None}
        for r in top.itertuples(index=False)
    ]
    # ru_maxrss on macOS is bytes; on Linux it is kilobytes
    peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    if sys.platform != "darwin":
        peak = peak * 1024
    print(json.dumps({"rows": rows, "peakRssBytes": peak}))

if __name__ == "__main__":
    main()
