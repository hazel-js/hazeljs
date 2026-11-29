# Changelog

## 2.2.0

- Added typed DataFrame queries over records, CSV, and Parquet using DuckDB.
- Added versioned query plans, host-managed dataset scoping, and bigint-safe JSON.
- Added DuckDB-backed numeric column summaries for the optional Stats adapter.
- Bound filter parameters in query explanations and preserved aggregate aliases through serialization.
- Enforced the source-column allowlist before running registered queries.
- Added pandas-style `head()` and `tail()` with a default of five rows and support for negative counts.
