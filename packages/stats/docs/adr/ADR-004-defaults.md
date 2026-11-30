# ADR-004: Statistical defaults

- Independent means: **Welch** t-test unless `equalVariance: true`.
- Variance: callers pass `ddof` explicitly where relevant; describe documents population (`ddof=0`) vs sample (`ddof=1`).
- Quantiles: linear (Hyndman–Fan type 7) interpolation.
