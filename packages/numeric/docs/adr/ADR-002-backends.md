# ADR-002: Backend abstraction

## Decision

Phase 1 ships a minimal `NumericBackend` registry with a single `typescript`
backend. Native, WASM, and GPU backends are deferred; no empty placeholder packages.

Phase 2 dispatches matrix multiplication, linear solves, and Cholesky through
the registry. Automatic dispatch tries registered backends in registration
order before falling back to TypeScript. An explicit backend selection requires
that backend to support the operation. Only backend selection is active in
`configure()`.

## Rationale

Correct portable kernels first; accelerate after correctness and benchmarks exist.
