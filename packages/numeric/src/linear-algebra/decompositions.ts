import type { NDArray } from '../core/ndarray';
import { NumericError, ShapeError } from '../errors';
import { finiteWorkspace, requireMatrix, resultArray } from './matrix-data';

export type LUResult = {
  l: NDArray;
  u: NDArray;
  /** The original row at each row of L × U. */
  permutation: Uint32Array;
};

export type QRResult = { q: NDArray; r: NDArray };

function factorLU(a: NDArray): { packed: Float64Array; permutation: Uint32Array } {
  const [rows, cols] = a.shape;
  const packed = finiteWorkspace(a);
  const permutation = Uint32Array.from({ length: rows }, (_, i) => i);
  for (let k = 0; k < Math.min(rows, cols); k++) {
    let pivot = k;
    for (let i = k + 1; i < rows; i++) {
      if (Math.abs(packed[i * cols + k]) > Math.abs(packed[pivot * cols + k])) pivot = i;
    }
    if (pivot !== k) {
      [permutation[k], permutation[pivot]] = [permutation[pivot], permutation[k]];
      for (let j = 0; j < cols; j++) {
        const current = k * cols + j;
        const selected = pivot * cols + j;
        [packed[current], packed[selected]] = [packed[selected], packed[current]];
      }
    }
    const diagonal = packed[k * cols + k];
    if (diagonal === 0) continue;
    for (let i = k + 1; i < rows; i++) {
      const factor = packed[i * cols + k] / diagonal;
      packed[i * cols + k] = factor;
      for (let j = k + 1; j < cols; j++) {
        packed[i * cols + j] -= factor * packed[k * cols + j];
      }
    }
  }
  if (!packed.every(Number.isFinite)) throw new NumericError('LU factors exceed float64 range');
  return { packed, permutation };
}

/** Factor a real matrix with partial row pivoting. */
export function lu(a: NDArray): LUResult {
  requireMatrix(a, 'lu');
  const [rows, cols] = a.shape;
  const k = Math.min(rows, cols);
  const { packed, permutation } = factorLU(a);
  const l = new Float64Array(rows * k);
  const u = new Float64Array(k * cols);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < Math.min(i, k); j++) l[i * k + j] = packed[i * cols + j];
    if (i < k) {
      l[i * k + i] = 1;
      u.set(packed.subarray(i * cols + i, (i + 1) * cols), i * cols + i);
    }
  }
  return { l: resultArray(l, [rows, k]), u: resultArray(u, [k, cols]), permutation };
}

export function solveTypeScript(a: NDArray, b: NDArray): NDArray {
  requireMatrix(a, 'solve');
  const [n, cols] = a.shape;
  if (n !== cols) throw new ShapeError('solve requires a square coefficient matrix');
  if ((b.ndim !== 1 && b.ndim !== 2) || b.shape[0] !== n) {
    throw new ShapeError('solve requires a vector or matrix with matching rows');
  }
  const { packed, permutation } = factorLU(a);
  const rhs = finiteWorkspace(b);
  const width = b.ndim === 1 ? 1 : b.shape[1];
  const x = new Float64Array(rhs.length);

  // Permute the right-hand sides and solve LY = PB, then UX = Y.
  for (let i = 0; i < n; i++) {
    const start = permutation[i] * width;
    x.set(rhs.subarray(start, start + width), i * width);
    for (let k = 0; k < i; k++) {
      for (let j = 0; j < width; j++) x[i * width + j] -= packed[i * n + k] * x[k * width + j];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    const diagonal = packed[i * n + i];
    if (diagonal === 0) throw new NumericError('solve requires a nonsingular matrix');
    for (let k = i + 1; k < n; k++) {
      for (let j = 0; j < width; j++) x[i * width + j] -= packed[i * n + k] * x[k * width + j];
    }
    for (let j = 0; j < width; j++) x[i * width + j] /= diagonal;
  }
  return resultArray(x, b.shape);
}

/** Reduced Householder QR. Reflectors are stored below the diagonal of the workspace. */
export function qr(a: NDArray): QRResult {
  requireMatrix(a, 'qr');
  const [rows, cols] = a.shape;
  const k = Math.min(rows, cols);
  const packed = finiteWorkspace(a);
  const coefficients = new Float64Array(k);
  for (let i = 0; i < k; i++) {
    let tailNorm = 0;
    for (let row = i + 1; row < rows; row++)
      tailNorm = Math.hypot(tailNorm, packed[row * cols + i]);
    if (tailNorm === 0) continue;
    const first = packed[i * cols + i];
    const diagonal = (first >= 0 ? -1 : 1) * Math.hypot(first, tailNorm);
    if (!Number.isFinite(diagonal)) throw new NumericError('QR factor exceeds float64 range');
    const tau = 1 - first / diagonal;
    coefficients[i] = tau;
    for (let row = i + 1; row < rows; row++) {
      packed[row * cols + i] = -(packed[row * cols + i] / diagonal) / tau;
    }
    packed[i * cols + i] = diagonal;
    applyReflector(packed, cols, i + 1, packed, cols, rows, i, tau);
  }
  const q = new Float64Array(rows * k);
  const r = new Float64Array(k * cols);
  for (let i = 0; i < k; i++) {
    q[i * k + i] = 1;
    r.set(packed.subarray(i * cols + i, (i + 1) * cols), i * cols + i);
  }
  for (let i = k - 1; i >= 0; i--) {
    if (coefficients[i] !== 0) applyReflector(q, k, i, packed, cols, rows, i, coefficients[i]);
  }
  return { q: resultArray(q, [rows, k]), r: resultArray(r, [k, cols]) };
}

function applyReflector(
  target: Float64Array,
  width: number,
  startColumn: number,
  packed: Float64Array,
  cols: number,
  rows: number,
  k: number,
  tau: number
): void {
  for (let j = startColumn; j < width; j++) {
    let projection = target[k * width + j];
    for (let i = k + 1; i < rows; i++) projection += packed[i * cols + k] * target[i * width + j];
    // Apply the leading and trailing components separately to avoid doubling a large projection.
    target[k * width + j] = target[k * width + j] - projection - (tau - 1) * projection;
    for (let i = k + 1; i < rows; i++)
      target[i * width + j] -= tau * packed[i * cols + k] * projection;
  }
}

export function choleskyTypeScript(a: NDArray): NDArray {
  requireMatrix(a, 'cholesky');
  const [n, cols] = a.shape;
  if (n !== cols) throw new ShapeError('cholesky requires a square matrix');
  const input = finiteWorkspace(a);
  const l = new Float64Array(input.length);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      const value = input[i * n + j];
      const reflected = input[j * n + i];
      if (
        Math.abs(value - reflected) >
        8 * Number.EPSILON * Math.max(Math.abs(value), Math.abs(reflected))
      ) {
        throw new NumericError('cholesky requires a symmetric matrix');
      }
      let sum = value;
      for (let k = 0; k < j; k++) sum -= l[i * n + k] * l[j * n + k];
      if (i === j) {
        if (!(sum > 0)) throw new NumericError('cholesky requires a positive-definite matrix');
        l[i * n + i] = Math.sqrt(sum);
      } else {
        l[i * n + j] = sum / l[j * n + j];
      }
    }
  }
  return resultArray(l, a.shape);
}
