import { NDArray } from '../core/ndarray';
import { compareOp } from '../backends/typescript/kernels';
import type { ArrayOrScalar } from '../arithmetic';

export function equal(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return compareOp(a, b, sameValue);
}
export function notEqual(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return compareOp(a, b, (x, y) => !sameValue(x, y));
}

function sameValue(a: number | bigint, b: number | bigint): boolean {
  if (typeof a === 'bigint' && typeof b === 'number') return Number.isInteger(b) && a === BigInt(b);
  if (typeof b === 'bigint' && typeof a === 'number') return Number.isInteger(a) && b === BigInt(a);
  return a === b;
}
export function greater(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return compareOp(a, b, (x, y) => x > y);
}
export function greaterEqual(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return compareOp(a, b, (x, y) => x >= y);
}
export function less(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return compareOp(a, b, (x, y) => x < y);
}
export function lessEqual(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return compareOp(a, b, (x, y) => x <= y);
}

export const eq = equal;
export const ne = notEqual;
export const gt = greater;
export const ge = greaterEqual;
export const lt = less;
export const le = lessEqual;

export function attachComparisonMethods(): void {
  const proto = NDArray.prototype as unknown as Record<string, unknown>;
  proto.eq = function (this: NDArray, other: ArrayOrScalar): NDArray {
    return equal(this, other);
  };
  proto.gt = function (this: NDArray, other: ArrayOrScalar): NDArray {
    return greater(this, other);
  };
  proto.ge = function (this: NDArray, other: ArrayOrScalar): NDArray {
    return greaterEqual(this, other);
  };
  proto.lt = function (this: NDArray, other: ArrayOrScalar): NDArray {
    return less(this, other);
  };
  proto.le = function (this: NDArray, other: ArrayOrScalar): NDArray {
    return lessEqual(this, other);
  };
}
