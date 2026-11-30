# @hazeljs/numeric

NumPy-inspired arrays, linear algebra, and seeded random sampling for TypeScript.

[![npm version](https://img.shields.io/npm/v/@hazeljs/numeric.svg)](https://www.npmjs.com/package/@hazeljs/numeric)
[![npm downloads](https://img.shields.io/npm/dm/@hazeljs/numeric)](https://www.npmjs.com/package/@hazeljs/numeric)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](https://www.apache.org/licenses/LICENSE-2.0)

## Features

- **TypedArray-backed arrays** – Create multidimensional arrays with explicit dtypes, shapes, strides, and views.
- **Array operations** – Broadcast arithmetic, reshape data, sort or mask values, and compute reductions.
- **Linear algebra** – Multiply matrices, solve linear systems, and compute LU, QR, Cholesky, or SVD.
- **Seeded sampling** – Reproduce simulations and randomized tests.
- **Portable TypeScript backend** – Use the bundled backend or register a backend for supported operations.

## Installation

```bash
npm install @hazeljs/numeric
```

Requires **Node.js 20 or later**. Numeric has zero npm runtime dependencies.

## Quick Start

```typescript
import { array, zeros, add, matmul, random, stats } from '@hazeljs/numeric';
// or: import * as np from '@hazeljs/numeric';

const matrix = array([
  [1, 2, 3],
  [4, 5, 6],
]);

console.log(matrix.shape); // [2, 3]

const doubled = matrix.mul(2);
const broadcast = add(matrix, array([10, 20, 30]));

const A = zeros([64, 64]);
const B = random.normal({ shape: [64, 64], seed: 1 });
const C = matmul(A.add(1), B);

console.log(stats.describe(array([10, 20, 30, 40, 50])));
```

## NumPy Migration

```python
import numpy as np
a = np.array([1, 2, 3])
b = np.array([4, 5, 6])
print(np.dot(a, b))
```

```typescript
import * as np from '@hazeljs/numeric';
const a = np.array([1, 2, 3]);
const b = np.array([4, 5, 6]);
console.log(np.dot(a, b).get());
```

### NumPy-style operations

```ts
import * as np from '@hazeljs/numeric';

const input = np.reshape(np.arange(1, 7), [2, -1]);
const totals = np.cumsum(input, { axis: 0 });
const order = input.argsort({ descending: true });
const kept = np.where(input.gt(3), input, 0);

console.log(totals.toArray()); // [[1, 2, 3], [5, 7, 9]]
console.log(order.toArray()); // [[2, 1, 0], [2, 1, 0]]
console.log(kept.toArray()); // [[0, 0, 0], [4, 5, 6]]
```

| Workflow                             | Numeric API                                                                                                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create an array from a template      | `zeros_like`, `ones_like`, `full_like` preserve the template shape and dtype by default. CamelCase names are also available.                                                  |
| Change shape or axis layout          | `reshape`, `ravel`, `transpose`, `squeeze`, `expand_dims`, `swapaxes`, `moveaxis`, `broadcast_to`. Reshape can infer one dimension denoted by `-1`.                           |
| Sort or find distinct values         | `sort` and `argsort` default to the last axis. Pass `{ axis: null }` to flatten. Ties are stable and NaN sorts last. `unique` returns sorted values from the flattened input. |
| Scan or reduce                       | `cumsum`, `cumprod`, `prod`, `var`, `nansum`, `nanmean`, `nanmin`, `nanmax`. The cumulative functions flatten by default. The NaN reductions operate on the whole array.      |
| Chain operations and extract results | `.T`, `.dot()`, `.matmul()`, `.argsort()`, `.prod()`, `.var()`, `.std()`, `.item()`, `.tolist()`.                                                                             |

Use `sort(a)` to get a sorted copy. Axis and direction options use TypeScript
objects, and arithmetic follows Hazel Numeric dtype promotion.

### Dtypes and Variance

- `int64` and `uint64` use BigInt TypedArrays. Float-based operations reject
  BigInt inputs that cannot be converted exactly to the working float dtype.
- Sparse arrays, FFT, and hardware-specific backends are on the roadmap.
- Variance / `stats.describe` use **population** variance (`ddof=0`) by default.

## API Overview

| Area                            | Status                                          |
| ------------------------------- | ----------------------------------------------- |
| NDArray + dtypes + strides      | Stable                                          |
| Creation (`zeros`, `arange`, …) | Stable                                          |
| Broadcasting arithmetic         | Stable                                          |
| Math / reductions / indexing    | Stable                                          |
| `dot` / `matmul` / `outer`      | Stable (column-pack + unrolled TypedArray GEMM) |
| Seeded RNG                      | Stable (not CSPRNG)                             |
| Native / WASM / GPU             | Roadmap                                         |

See the [architecture decision records](https://github.com/hazel-js/hazeljs/tree/main/packages/numeric/docs/adr).

## Linear solves and decompositions

```ts
import { array, explain } from '@hazeljs/numeric';
import { solve, lu, qr, cholesky, svd } from '@hazeljs/numeric/linalg';

const a = array([
  [4, 2],
  [2, 3],
]);
const x = solve(a, array([6, 5])); // [1, 1]
const { l, u, permutation } = lu(a);
const { q, r } = qr(a);
const lower = cholesky(a);
const { u, s, vt } = svd(a);
const plan = explain({ operation: 'solve', shapes: [a.shape, [2]], dtype: a.dtype });
```

The TypeScript routines return float64 results. `solve(a, b)` accepts a square
coefficient matrix and a vector or matrix of right-hand sides. For LU,
`permutation[i]` is the original row at row `i` of `L × U`. Reduced QR returns
`Q` with `min(rows, columns)` orthonormal columns and the corresponding upper
trapezoidal `R`. Cholesky returns a lower triangular factor of a symmetric
positive-definite matrix. [LAPACK routine reference](https://www.netlib.org/lapack/double/)

`svd(a)` returns reduced factors with shapes `[m, k]`, `[k]`, and `[k, n]`,
where `k = min(m, n)`. The nonnegative singular values in `s` are sorted in
descending order. Reconstruct the input with `matmul(multiply(u, s), vt)`.
Signs within a pair of singular vectors can vary, and a repeated singular
value can have more than one valid orthonormal basis.
The TypeScript implementation uses one-sided Jacobi rotations. [LAPACK Jacobi SVD reference](https://www.netlib.org/lapack/explore-html/d9/deb/group__gesvj_ga7aec05d2a1523bbeee77ece21b12187c.html)

`matmul`, `solve`, and `cholesky` use the backend registry. In automatic mode,
the planner chooses the first registered backend that supports the operation,
with TypeScript as the fallback. Set `configure({ backend: 'typescript' })`
to select the TypeScript implementation globally, or pass `{ backend }` for
an individual call. `explain` reports the chosen backend and estimates input storage.

## Roadmap

- **Phase 2:** TypeScript solves, LU, QR, Cholesky, SVD, and backend selection are available. Native BLAS / Apple Accelerate remains planned.
- **Phase 3:** HazelFrame / Arrow interop
- **Phase 4:** WASM SIMD, sparse, FFT, lazy fusion
- **Phase 5:** WebGPU, agent tools

## License

Apache-2.0

## Links

- [Documentation](https://hazeljs.ai/docs/packages/numeric)
- [GitHub](https://github.com/hazel-js/hazeljs)
- [Issues](https://github.com/hazel-js/hazeljs/issues)
- [Homepage](https://hazeljs.ai)
- [Benchmarks](https://hazeljs.ai/compare/numeric-performance)
