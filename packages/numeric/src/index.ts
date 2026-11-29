/**
 * @hazeljs/numeric — high-performance numerical computing for TypeScript.
 * TypedArray-backed NDArrays with a portable TypeScript backend.
 */

import './ndarray-methods';

export { NDArray } from './core/ndarray';
export type { DType, Scalar, NumericTypedArray } from './core/dtype';
export {
  NumericError,
  ShapeError,
  DTypeError,
  BroadcastingError,
  MemoryLimitError,
} from './errors';

export {
  array,
  asarray,
  zeros,
  ones,
  full,
  empty,
  zerosLike,
  zerosLike as zeros_like,
  onesLike,
  onesLike as ones_like,
  fullLike,
  fullLike as full_like,
  arange,
  linspace,
  logspace,
  eye,
  identity,
  diag,
  fromTypedArray,
  fromBuffer,
  fromIterable,
} from './creation';

export {
  add,
  subtract,
  multiply,
  divide,
  floorDivide,
  remainder,
  mod,
  power,
  negative,
  positive,
  absolute,
  reciprocal,
  square,
  sqrt,
  cbrt,
  clip,
  minimum,
  maximum,
  sign,
} from './arithmetic';

export {
  exp,
  exp2,
  expm1,
  log,
  log2,
  log10,
  log1p,
  sin,
  cos,
  tan,
  asin,
  acos,
  atan,
  atan2,
  hypot,
  sinh,
  cosh,
  tanh,
  asinh,
  acosh,
  atanh,
  round,
  floor,
  ceil,
  trunc,
  fix,
  isNaN,
  isNaN as isnan,
  isFinite,
  isFinite as isfinite,
  isInf,
  isInf as isinf,
  isClose,
  isClose as isclose,
  allClose,
  allClose as allclose,
} from './math';

export {
  equal,
  notEqual,
  greater,
  greaterEqual,
  less,
  lessEqual,
  eq,
  ne,
  gt,
  ge,
  lt,
  le,
} from './comparison';

export {
  sum,
  product,
  mean,
  median,
  min,
  max,
  argmin,
  argmax,
  variance,
  variance as var,
  product as prod,
  std,
  any,
  all,
  countNonzero,
  countNonzero as count_nonzero,
  cumulativeSum,
  cumsum,
  cumulativeProduct,
  cumprod,
  nanSum,
  nanSum as nansum,
  nanMean,
  nanMean as nanmean,
  nanMin,
  nanMin as nanmin,
  nanMax,
  nanMax as nanmax,
} from './reduction';
export { sort, argsort, unique } from './ordering';
export type { SortOptions } from './ordering';

export { slice, row, column, select } from './indexing';
export type { SliceSpec } from './indexing';

export {
  concatenate,
  reshape,
  transpose,
  ravel,
  squeeze,
  where,
  stack,
  hstack,
  vstack,
  expandDims,
  expandDims as expand_dims,
  swapAxes,
  swapAxes as swapaxes,
  moveAxis,
  moveAxis as moveaxis,
  split,
  repeat,
  tile,
  roll,
  flip,
  pad,
  broadcastTo,
  broadcastTo as broadcast_to,
} from './manipulation';

export {
  dot,
  matmul,
  outer,
  inner,
  trace,
  norm,
  solve,
  lu,
  qr,
  cholesky,
  svd,
  linalg,
} from './linear-algebra';
export type { LUResult, QRResult, SVDResult } from './linear-algebra';
export { random, createGenerator, RandomGenerator } from './random';
export { stats, quantile, percentile, cov, corrcoef } from './statistics';
export type { DescribeResult } from './statistics';
export {
  numeric,
  configure,
  execute,
  explain,
  registerBackend,
  listBackends,
  getBackend,
} from './execution';
export type {
  BackendCapabilities,
  ExecutionOptions,
  NumericBackend,
  OperationDescriptor,
} from './execution';

// NumPy-style namespace convenience is `import * as np from '@hazeljs/numeric'`
