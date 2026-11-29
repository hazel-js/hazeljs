import { attachArithmeticMethods } from './arithmetic';
import type { ArrayOrScalar } from './arithmetic';
import { attachComparisonMethods } from './comparison';
import { attachIndexingMethods } from './indexing';
import type { SliceSpec } from './indexing';
import { attachReductionMethods } from './reduction';
import { product, std, variance, type ReduceOpts } from './reduction';
import { NDArray } from './core/ndarray';
import { dot, matmul } from './linear-algebra';
import type { ExecutionOptions } from './execution';
import { argsort, type SortOptions } from './ordering';

declare module './core/ndarray' {
  interface NDArray {
    add(other: ArrayOrScalar): NDArray;
    sub(other: ArrayOrScalar): NDArray;
    mul(other: ArrayOrScalar): NDArray;
    div(other: ArrayOrScalar): NDArray;
    pow(other: ArrayOrScalar): NDArray;
    neg(): NDArray;
    abs(): NDArray;
    eq(other: ArrayOrScalar): NDArray;
    gt(other: ArrayOrScalar): NDArray;
    ge(other: ArrayOrScalar): NDArray;
    lt(other: ArrayOrScalar): NDArray;
    le(other: ArrayOrScalar): NDArray;
    slice(...specs: SliceSpec[]): NDArray;
    row(i: number): NDArray;
    column(j: number): NDArray;
    select(mask: NDArray): NDArray;
    sum(opts?: ReduceOpts): NDArray;
    mean(opts?: ReduceOpts): NDArray;
    min(opts?: ReduceOpts): NDArray;
    max(opts?: ReduceOpts): NDArray;
    prod(opts?: ReduceOpts): NDArray;
    var(opts?: ReduceOpts): NDArray;
    std(opts?: ReduceOpts): NDArray;
    dot(other: ArrayOrScalar): NDArray;
    matmul(other: NDArray, options?: ExecutionOptions): NDArray;
    argsort(options?: SortOptions): NDArray;
  }
}

attachArithmeticMethods();
attachComparisonMethods();
attachIndexingMethods();
attachReductionMethods();

NDArray.prototype.prod = function (opts): NDArray {
  return product(this, opts);
};
NDArray.prototype.var = function (opts): NDArray {
  return variance(this, opts);
};
NDArray.prototype.std = function (opts): NDArray {
  return std(this, opts);
};
NDArray.prototype.dot = function (other): NDArray {
  return dot(this, other);
};
NDArray.prototype.matmul = function (other, options): NDArray {
  return matmul(this, other, options);
};
NDArray.prototype.argsort = function (options): NDArray {
  return argsort(this, options);
};
