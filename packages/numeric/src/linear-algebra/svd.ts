import type { NDArray } from '../core/ndarray';
import { NumericError } from '../errors';
import { finiteWorkspace, requireMatrix, resultArray } from './matrix-data';

export type SVDResult = {
  u: NDArray;
  /** Singular values in descending order. */
  s: NDArray;
  vt: NDArray;
};

/** Reduced one-sided Jacobi SVD of a finite real matrix. */
export function svd(a: NDArray): SVDResult {
  requireMatrix(a, 'svd');
  const [m, n] = a.shape;
  const rows = Math.max(m, n);
  const k = Math.min(m, n);
  const input = finiteWorkspace(a);
  // Always work on the tall orientation. Columns are contiguous in the workspace.
  const work = m < n ? input : transpose(input, m, n);
  const right = new Float64Array(k * k);
  const norms = new Float64Array(k);
  const scales = new Float64Array(k);
  for (let j = 0; j < k; j++) {
    right[j * k + j] = 1;
    const start = j * rows;
    let scale = 0;
    for (let i = start; i < start + rows; i++) scale = Math.max(scale, Math.abs(work[i]));
    scales[j] = scale || 1;
    if (scale > 0) {
      for (let i = start; i < start + rows; i++) work[i] /= scale;
      norms[j] = columnNorm(work, start, rows);
    }
  }
  orthogonalize(work, right, norms, scales, rows);

  const values = norms.map((norm, j) => norm * scales[j]);
  const order = Array.from(values.keys()).sort(
    (a, b) => values[b] - values[a] || Number(norms[b] > 0) - Number(norms[a] > 0)
  );
  const singular = new Float64Array(k);
  const left = new Float64Array(rows * k);
  const sortedRight = new Float64Array(k * k);
  const leverage = norms.includes(0) ? new Float64Array(rows) : undefined;
  for (let j = 0; j < k; j++) {
    const source = order[j];
    const norm = norms[source];
    singular[j] = values[source];
    sortedRight.set(right.subarray(source * k, (source + 1) * k), j * k);
    if (norm > 0) {
      for (let i = 0; i < rows; i++) left[j * rows + i] = work[source * rows + i] / norm;
    } else if (leverage) {
      completeBasis(left, leverage, j);
    }
    if (leverage) {
      for (let i = 0; i < rows; i++) leverage[i] += left[j * rows + i] ** 2;
    }
  }
  return {
    u: resultArray(m < n ? transpose(sortedRight, k, k) : transpose(left, k, rows), [m, k]),
    s: resultArray(singular, [k]),
    vt: resultArray(m < n ? left : sortedRight, [k, n]),
  };
}

function transpose(data: Float64Array, rows: number, cols: number): Float64Array {
  const out = new Float64Array(data.length);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) out[j * rows + i] = data[i * cols + j];
  }
  return out;
}

/** Scaled sum of squares avoids squaring the largest or smallest entries directly. */
function columnNorm(data: Float64Array, start: number, length: number): number {
  let scale = 0;
  let sum = 1;
  for (let i = start; i < start + length; i++) {
    const magnitude = Math.abs(data[i]);
    if (magnitude === 0) continue;
    if (magnitude > scale) {
      sum = 1 + sum * (scale / magnitude) ** 2;
      scale = magnitude;
    } else {
      sum += (magnitude / scale) ** 2;
    }
  }
  const norm = scale * Math.sqrt(sum);
  if (!Number.isFinite(norm)) throw new NumericError('SVD singular values exceed float64 range');
  return norm;
}

function orthogonalize(
  work: Float64Array,
  right: Float64Array,
  norms: Float64Array,
  scales: Float64Array,
  rows: number
): void {
  const k = norms.length;
  const tolerance = Number.EPSILON * Math.max(8, Math.sqrt(rows));
  for (let sweep = 0; sweep < 100; sweep++) {
    let changed = false;
    for (let p = 0; p < k; p++) {
      for (let q = p + 1; q < k; q++) {
        const normP = norms[p];
        const normQ = norms[q];
        if (normP === 0 || normQ === 0) continue;
        const startP = p * rows;
        const startQ = q * rows;
        let correlation = 0;
        for (let i = 0; i < rows; i++) {
          correlation += (work[startP + i] / normP) * (work[startQ + i] / normQ);
        }
        if (Math.abs(correlation) <= tolerance) continue;
        const commonScale = Math.max(scales[p], scales[q]);
        const relativeP = normP * (scales[p] / commonScale);
        const relativeQ = normQ * (scales[q] / commonScale);
        const pIsSmaller = relativeP < relativeQ;
        const ratio = Math.min(relativeP, relativeQ) / Math.max(relativeP, relativeQ);
        const diff = (pIsSmaller ? 1 : -1) * (1 - ratio) * (1 + ratio);
        const cross = 2 * correlation * ratio;
        const tangentOverRatio =
          diff === 0
            ? Math.sign(correlation)
            : (2 * correlation) / (diff + Math.sign(diff) * Math.hypot(diff, cross));
        const tangent = ratio * tangentOverRatio;
        const cosine = 1 / Math.hypot(1, tangent);
        // Work in each column's units so the smaller column can still rotate
        // when the angle itself underflows.
        const pMix = cosine * tangentOverRatio * (pIsSmaller ? 1 : ratio ** 2) * normP;
        const qMix = cosine * tangentOverRatio * (pIsSmaller ? ratio ** 2 : 1) * normQ;
        for (let i = 0; i < rows; i++) {
          const a = work[startP + i];
          const b = work[startQ + i];
          work[startP + i] = cosine * a - pMix * (b / normQ);
          work[startQ + i] = cosine * b + qMix * (a / normP);
        }
        rotate(right, k, p, q, cosine, tangent * cosine);
        norms[p] = columnNorm(work, startP, rows);
        norms[q] = columnNorm(work, startQ, rows);
        changed = true;
      }
    }
    if (!changed) return;
  }
  throw new NumericError('SVD did not converge after 100 sweeps');
}

function rotate(
  data: Float64Array,
  rows: number,
  p: number,
  q: number,
  cosine: number,
  sine: number
): void {
  for (let i = 0; i < rows; i++) {
    const left = data[p * rows + i];
    const right = data[q * rows + i];
    data[p * rows + i] = cosine * left - sine * right;
    data[q * rows + i] = sine * left + cosine * right;
  }
}

function completeBasis(left: Float64Array, leverage: Float64Array, column: number): void {
  // Choose the coordinate direction with the largest residual from the existing span.
  const rows = leverage.length;
  let pivot = 0;
  for (let i = 1; i < rows && leverage[pivot] > 0; i++) {
    if (leverage[i] < leverage[pivot]) pivot = i;
  }
  const start = column * rows;
  left[start + pivot] = 1;
  if (leverage[pivot] === 0) return;
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < column; j++) {
      let projection = 0;
      for (let i = 0; i < rows; i++) projection += left[j * rows + i] * left[start + i];
      for (let i = 0; i < rows; i++) left[start + i] -= projection * left[j * rows + i];
    }
  }
  const norm = columnNorm(left, start, rows);
  for (let i = 0; i < rows; i++) left[start + i] /= norm;
}
