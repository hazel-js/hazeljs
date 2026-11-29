# ADR-003: Zero production dependencies (Phase 1)

## Decision

`@hazeljs/numeric` has no runtime npm dependencies and does not require
`@hazeljs/core`, agents, DuckDB, Rust, or Python.

## Rationale

Independent installability and simple deployment for Node/Bun/Deno consumers.
