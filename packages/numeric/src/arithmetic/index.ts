import type { Scalar } from '../core/dtype';
import { NDArray } from '../core/ndarray';
import { binaryOp, unaryOp } from '../backends/typescript/kernels';

export type ArrayOrScalar = NDArray | Scalar;

export function add(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(
    a,
    b,
    (x, y) => x + y,
    (x, y) => x + y
  );
}
export function subtract(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(
    a,
    b,
    (x, y) => x - y,
    (x, y) => x - y
  );
}
export function multiply(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(
    a,
    b,
    (x, y) => x * y,
    (x, y) => x * y
  );
}
export function divide(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(a, b, (x, y) => x / y);
}
export function floorDivide(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(
    a,
    b,
    (x, y) => Math.floor(x / y),
    (x, y) => x / y
  );
}
export function remainder(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(
    a,
    b,
    (x, y) => x % y,
    (x, y) => x % y
  );
}
export function mod(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(a, b, (x, y) => ((x % y) + y) % y);
}
export function power(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(a, b, (x, y) => x ** y);
}
export function negative(a: ArrayOrScalar): NDArray {
  return unaryOp(a, (x) => -x);
}
export function positive(a: ArrayOrScalar): NDArray {
  return unaryOp(a, (x) => +x);
}
export function absolute(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.abs);
}
export function reciprocal(a: ArrayOrScalar): NDArray {
  return unaryOp(a, (x) => 1 / x);
}
export function square(a: ArrayOrScalar): NDArray {
  return unaryOp(a, (x) => x * x);
}
export function sqrt(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.sqrt);
}
export function cbrt(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.cbrt);
}
export function clip(a: ArrayOrScalar, min: number, max: number): NDArray {
  return unaryOp(a, (x) => Math.min(max, Math.max(min, x)));
}
export function minimum(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(a, b, Math.min);
}
export function maximum(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(a, b, Math.max);
}
export function sign(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.sign);
}

/** Attach method-style ops on NDArray prototype. */
export function attachArithmeticMethods(): void {
  const proto = NDArray.prototype as unknown as Record<string, unknown>;
  proto.add = function (this: NDArray, other: ArrayOrScalar): NDArray {
    return add(this, other);
  };
  proto.sub = function (this: NDArray, other: ArrayOrScalar): NDArray {
    return subtract(this, other);
  };
  proto.mul = function (this: NDArray, other: ArrayOrScalar): NDArray {
    return multiply(this, other);
  };
  proto.div = function (this: NDArray, other: ArrayOrScalar): NDArray {
    return divide(this, other);
  };
  proto.pow = function (this: NDArray, other: ArrayOrScalar): NDArray {
    return power(this, other);
  };
  proto.neg = function (this: NDArray): NDArray {
    return negative(this);
  };
  proto.abs = function (this: NDArray): NDArray {
    return absolute(this);
  };
}
