# ADR-005: Interop deferred

## Decision

HazelFrame, Apache Arrow, and ML adapters are out of Phase 1 to avoid circular
dependencies and unverified zero-copy claims.

## Rationale

Keep the numerical core independent; add optional adapters in Phase 3.
