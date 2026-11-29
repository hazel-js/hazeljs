/** Row-major (C-order) strides in elements. */
export function rowMajorStrides(shape: readonly number[]): number[] {
  const strides = new Array<number>(shape.length);
  let step = 1;
  for (let i = shape.length - 1; i >= 0; i--) {
    strides[i] = shape[i] === 0 ? 0 : step;
    step *= Math.max(shape[i], 1);
  }
  return strides;
}

export function isContiguous(
  shape: readonly number[],
  strides: readonly number[],
  offset = 0
): boolean {
  if (offset !== 0) return false;
  const expected = rowMajorStrides(shape);
  if (expected.length !== strides.length) return false;
  for (let i = 0; i < strides.length; i++) {
    if (shape[i] <= 1) continue;
    if (strides[i] !== expected[i]) return false;
  }
  return true;
}

/** Flat index from multi-index. */
export function flatIndex(
  indices: readonly number[],
  strides: readonly number[],
  offset: number
): number {
  let idx = offset;
  for (let i = 0; i < indices.length; i++) idx += indices[i] * strides[i];
  return idx;
}
