# ADR-001: TypedArray storage

## Decision

`NDArray` stores elements in a contiguous TypedArray (or BigInt TypedArray) with
explicit `shape`, `strides`, and `offset`. Nested JavaScript arrays are only used
at the API boundary (`array()` / `toArray()`).

## Rationale

TypedArrays minimize allocation and enable future SIMD/native backends without
changing the public model.
