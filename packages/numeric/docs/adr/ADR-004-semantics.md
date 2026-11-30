# ADR-004: NumPy-inspired semantics

## Decision

Broadcasting and dtype promotion follow NumPy rules where practical.
`int64` / `uint64` use BigInt TypedArrays; conversion to `number` is never silent
when precision would be lost.

## Rationale

Predictable migration from NumPy with documented JS differences.
