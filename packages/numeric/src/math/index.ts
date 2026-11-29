import { coerceScalar } from '../core/dtype';
import { NDArray } from '../core/ndarray';
import { binaryOp, compareOp, unaryOp } from '../backends/typescript/kernels';
import type { ArrayOrScalar } from '../arithmetic';

export function exp(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.exp);
}
export function exp2(a: ArrayOrScalar): NDArray {
  return unaryOp(a, (x) => 2 ** x);
}
export function expm1(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.expm1);
}
export function log(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.log);
}
export function log2(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.log2);
}
export function log10(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.log10);
}
export function log1p(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.log1p);
}

export function sin(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.sin);
}
export function cos(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.cos);
}
export function tan(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.tan);
}
export function asin(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.asin);
}
export function acos(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.acos);
}
export function atan(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.atan);
}
export function atan2(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(a, b, Math.atan2);
}
export function hypot(a: ArrayOrScalar, b: ArrayOrScalar): NDArray {
  return binaryOp(a, b, Math.hypot);
}

export function sinh(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.sinh);
}
export function cosh(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.cosh);
}
export function tanh(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.tanh);
}
export function asinh(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.asinh);
}
export function acosh(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.acosh);
}
export function atanh(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.atanh);
}

export function round(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.round);
}
export function floor(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.floor);
}
export function ceil(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.ceil);
}
export function trunc(a: ArrayOrScalar): NDArray {
  return unaryOp(a, Math.trunc);
}
export const fix = trunc;

export function isNaN(a: ArrayOrScalar): NDArray {
  return unaryOp(a, (x) => (Number.isNaN(x) ? 1 : 0), 'bool');
}
export function isFinite(a: ArrayOrScalar): NDArray {
  return unaryOp(a, (x) => (Number.isFinite(x) ? 1 : 0), 'bool');
}
export function isInf(a: ArrayOrScalar): NDArray {
  return unaryOp(a, (x) => (!Number.isFinite(x) && !Number.isNaN(x) ? 1 : 0), 'bool');
}

export function isClose(
  a: ArrayOrScalar,
  b: ArrayOrScalar,
  opts?: { rtol?: number; atol?: number }
): NDArray {
  const rtol = opts?.rtol ?? 1e-5;
  const atol = opts?.atol ?? 1e-8;
  return compareOp(a, b, (x, y) => {
    if (x === y && typeof x === 'bigint') return true;
    const left = Number(coerceScalar(x, 'float64'));
    const right = Number(coerceScalar(y, 'float64'));
    return Math.abs(left - right) <= atol + rtol * Math.abs(right);
  });
}

export function allClose(
  a: ArrayOrScalar,
  b: ArrayOrScalar,
  opts?: { rtol?: number; atol?: number }
): boolean {
  const c = isClose(a, b, opts);
  for (const v of c.values()) {
    if (!v) return false;
  }
  return true;
}
