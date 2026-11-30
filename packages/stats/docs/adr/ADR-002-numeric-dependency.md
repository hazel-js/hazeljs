# ADR-002: Numeric dependency

`@hazeljs/stats` depends on `@hazeljs/numeric` for NDArray and reductions.
Special functions (erf, incomplete gamma/beta) live in Stats `src/special/` for
Phase 1 and may migrate to Numeric when stable.
