import { NDArray } from '@hazeljs/numeric';
import { toFloat64Array } from '../core/observations';
import type { ArrayInput, NanPolicy } from '../core/types';
import { InsufficientDataError, NumericalError, ValidationError } from '../errors';

type DesignRow = readonly number[] | Float64Array | Float32Array;
export type DesignInput = readonly DesignRow[] | NDArray;

export type RegressionOptions = {
  /** Prepend an intercept column. Default true. */
  intercept?: boolean;
  /** Omit whole rows or reject nonfinite data. Default 'raise'. */
  nanPolicy?: Exclude<NanPolicy, 'propagate'>;
};

export function prepareDesign(
  input: DesignInput,
  response: ArrayInput,
  opts: RegressionOptions
): { x: Float64Array[]; y: Float64Array; omitted: number; intercept: boolean } {
  const y = toFloat64Array(response);
  const intercept = opts.intercept !== false;
  if (input instanceof NDArray && input.ndim !== 2) {
    throw new ValidationError('The design must be a two-dimensional matrix');
  }
  const rowCount = input instanceof NDArray ? input.shape[0] : input.length;
  const width = input instanceof NDArray ? input.shape[1] : (input[0]?.length ?? 0);
  const columnCount = width + Number(intercept);
  if (rowCount !== y.length) throw new ValidationError('Design and response lengths must match');
  if (columnCount === 0) throw new ValidationError('The design must have at least one column');
  const x: Float64Array[] = [];
  const values: number[] = [];
  for (let i = 0; i < rowCount; i++) {
    const row = new Float64Array(columnCount);
    if (intercept) row[0] = 1;
    if (input instanceof NDArray) {
      for (let j = 0; j < width; j++) row[j + Number(intercept)] = Number(input.get(i, j));
    } else {
      if (input[i].length !== width)
        throw new ValidationError('Design rows must have equal length');
      row.set(input[i], Number(intercept));
    }
    if (!Number.isFinite(y[i]) || !row.every(Number.isFinite)) {
      if (opts.nanPolicy === 'omit') continue;
      throw new ValidationError('Design and response must contain only finite values');
    }
    x.push(row);
    values.push(y[i]);
  }
  if (x.length <= columnCount) {
    throw new InsufficientDataError(
      'Regression requires more finite observations than coefficients'
    );
  }
  return { x, y: Float64Array.from(values), omitted: rowCount - x.length, intercept };
}

export function predictLinear(x: Float64Array[], coefficients: Float64Array): Float64Array {
  return Float64Array.from(x, (row) => {
    let value = 0;
    for (let j = 0; j < row.length; j++) value += row[j] * coefficients[j];
    return value;
  });
}

/** Solve least squares by scaled Householder QR. Weights are supplied as square roots. */
export function leastSquares(
  x: Float64Array[],
  y: Float64Array,
  rootWeights?: Float64Array
): { coefficients: Float64Array; standardErrors(scale: number): Float64Array } {
  const n = x.length;
  const p = x[0].length;
  const scales = new Float64Array(p);
  const qr = Array.from({ length: p }, (_, j) => {
    const column = Float64Array.from(x, (row, i) => row[j] * (rootWeights?.[i] ?? 1));
    for (const value of column) scales[j] = Math.max(scales[j], Math.abs(value));
    if (!Number.isFinite(scales[j])) throw new NumericalError('Design scaling overflowed');
    if (scales[j] === 0) throw new NumericalError('The design matrix is rank deficient');
    return column.map((value) => value / scales[j]);
  });
  const target = y.map((value, i) => value * (rootWeights?.[i] ?? 1));
  const rankTolerance = Number.EPSILON * Math.max(n, p) * Math.sqrt(n);

  for (let j = 0; j < p; j++) {
    const column = qr[j];
    let squaredNorm = 0;
    for (let i = j; i < n; i++) squaredNorm += column[i] ** 2;
    const norm = Math.sqrt(squaredNorm);
    if (!(norm > rankTolerance)) throw new NumericalError('The design matrix is rank deficient');
    const diagonal = column[j] >= 0 ? -norm : norm;
    const first = column[j] - diagonal;
    const tau = -first / diagonal;
    for (let i = j + 1; i < n; i++) column[i] /= first;
    column[j] = diagonal;

    for (let k = j + 1; k < p; k++) applyReflection(qr[k], column, j, tau);
    applyReflection(target, column, j, tau);
  }

  const coefficients = solveUpperTriangle(qr, target);
  return {
    coefficients: coefficients.map((value, j) => value / scales[j]),
    standardErrors(scale: number): Float64Array {
      // The diagonal of (X'WX)^-1 contains the squared row norms of R^-1.
      const squaredNorms = new Float64Array(p);
      const unit = new Float64Array(p);
      for (let j = 0; j < p; j++) {
        unit[j] = 1;
        const inverseColumn = solveUpperTriangle(qr, unit);
        for (let i = 0; i <= j; i++) squaredNorms[i] += inverseColumn[i] ** 2;
        unit[j] = 0;
      }
      return squaredNorms.map((value, j) => (Math.sqrt(value) * scale) / scales[j]);
    },
  };
}

function applyReflection(target: Float64Array, column: Float64Array, j: number, tau: number): void {
  let projection = target[j];
  for (let i = j + 1; i < target.length; i++) projection += column[i] * target[i];
  projection *= tau;
  target[j] -= projection;
  for (let i = j + 1; i < target.length; i++) target[i] -= projection * column[i];
}

function solveUpperTriangle(qr: Float64Array[], target: Float64Array): Float64Array {
  const solution = new Float64Array(qr.length);
  for (let i = qr.length - 1; i >= 0; i--) {
    let value = target[i];
    for (let j = i + 1; j < qr.length; j++) value -= qr[j][i] * solution[j];
    solution[i] = value / qr[i][i];
  }
  return solution;
}
