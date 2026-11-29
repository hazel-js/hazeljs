/**
 * Fast dense matmul for contiguous row-major Float64/Float32 buffers.
 *
 * Strategy: pack each column of B into a contiguous scratch vector, then
 * unrolled row·column dots (same idea as ml-matrix, on flat TypedArrays).
 * Empirically faster than naive ijk / blocked ikj in V8 for dense GEMM.
 */

/** C[m,n] = A[m,k] @ B[k,n], all row-major contiguous. */
export function matmulF64(
  A: Float64Array,
  B: Float64Array,
  m: number,
  k: number,
  n: number,
  C: Float64Array = new Float64Array(m * n)
): Float64Array {
  const Bcol = new Float64Array(k);
  for (let j = 0; j < n; j++) {
    for (let t = 0; t < k; t++) Bcol[t] = B[t * n + j];
    for (let i = 0; i < m; i++) {
      const aRow = i * k;
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;
      let s3 = 0;
      let t = 0;
      const k4 = k & ~3;
      for (; t < k4; t += 4) {
        s0 += A[aRow + t] * Bcol[t];
        s1 += A[aRow + t + 1] * Bcol[t + 1];
        s2 += A[aRow + t + 2] * Bcol[t + 2];
        s3 += A[aRow + t + 3] * Bcol[t + 3];
      }
      let s = s0 + s1 + s2 + s3;
      for (; t < k; t++) s += A[aRow + t] * Bcol[t];
      C[i * n + j] = s;
    }
  }
  return C;
}

export function matmulF32(
  A: Float32Array,
  B: Float32Array,
  m: number,
  k: number,
  n: number,
  C: Float32Array = new Float32Array(m * n)
): Float32Array {
  const Bcol = new Float32Array(k);
  for (let j = 0; j < n; j++) {
    for (let t = 0; t < k; t++) Bcol[t] = B[t * n + j];
    for (let i = 0; i < m; i++) {
      const aRow = i * k;
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;
      let s3 = 0;
      let t = 0;
      const k4 = k & ~3;
      for (; t < k4; t += 4) {
        s0 += A[aRow + t] * Bcol[t];
        s1 += A[aRow + t + 1] * Bcol[t + 1];
        s2 += A[aRow + t + 2] * Bcol[t + 2];
        s3 += A[aRow + t + 3] * Bcol[t + 3];
      }
      let s = s0 + s1 + s2 + s3;
      for (; t < k; t++) s += A[aRow + t] * Bcol[t];
      C[i * n + j] = s;
    }
  }
  return C;
}

export function dotF64(
  a: Float64Array,
  b: Float64Array,
  offsetA = 0,
  offsetB = 0,
  len = a.length
): number {
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  let s3 = 0;
  let i = 0;
  const n4 = len & ~3;
  for (; i < n4; i += 4) {
    s0 += a[offsetA + i] * b[offsetB + i];
    s1 += a[offsetA + i + 1] * b[offsetB + i + 1];
    s2 += a[offsetA + i + 2] * b[offsetB + i + 2];
    s3 += a[offsetA + i + 3] * b[offsetB + i + 3];
  }
  let s = s0 + s1 + s2 + s3;
  for (; i < len; i++) s += a[offsetA + i] * b[offsetB + i];
  return s;
}
