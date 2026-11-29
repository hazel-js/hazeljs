# Changelog

## 2.2.0

### Added

- TypedArray-backed `NDArray`, broadcasting, math and reductions, indexing, and seeded random generation.
- TypeScript dot products and matrix multiplication.
- TypeScript linear solves and LU, reduced QR, Cholesky, and reduced SVD decompositions.
- Backend dispatch and selection for matrix multiplication, solves, and Cholesky.
- NumPy-style ordering, conditional selection, creation helpers, shape functions, and cumulative scans, plus chainable linear algebra and reduction methods.

### Fixed

- Float64 linear algebra rejects BigInt inputs that would lose precision during conversion.
- BigInt comparisons retain integer precision, and casts and float-based reductions reject lossy inputs.
- The shipped entry points expose typed NDArray methods.
- Reverse slices, ragged array validation, and the 32-bit seeded RNG state behave consistently.
- Cumulative sums traverse every slice of the requested axis. Broadcasting preserves empty dimensions.
