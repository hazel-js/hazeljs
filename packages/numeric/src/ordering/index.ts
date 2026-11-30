import { createTypedArray, type Scalar } from '../core/dtype';
import { NDArray } from '../core/ndarray';
import { normalizeAxis } from '../core/shape';
import { array } from '../creation';
import { moveAxis } from '../manipulation';

export type SortOptions = { axis?: number | null; descending?: boolean };

/** Stable sorted copy. By default each slice along the last axis is sorted. */
export function sort(a: NDArray, options: SortOptions = {}): NDArray {
  return order(a, options, false);
}

/** Zero-based indices along the selected axis. Ties keep their input order. */
export function argsort(a: NDArray, options: SortOptions = {}): NDArray {
  return order(a, options, true);
}

/** Sorted distinct values from the flattened array, with one entry for NaN. */
export function unique(a: NDArray): NDArray {
  return array([...new Set(sort(a, { axis: null }).values())], { dtype: a.dtype });
}

function order(a: NDArray, options: SortOptions, indices: boolean): NDArray {
  const input = options.axis === null ? a.ravel() : a;
  const last = input.ndim - 1;
  const axis = normalizeAxis(options.axis ?? -1, input.ndim);
  const source = axis === last ? input : moveAxis(input, axis, last);
  const dtype = indices ? 'int32' : a.dtype;
  const data = createTypedArray(dtype, source.size);
  const values = source.toTypedArray();
  const width = source.shape[last];
  for (let start = 0; start < values.length; start += width) {
    const positions = Array.from({ length: width }, (_, i) => i);
    positions.sort((i, j) => compare(values[start + i], values[start + j], options.descending));
    for (let i = 0; i < width; i++) {
      data[start + i] = indices ? positions[i] : values[start + positions[i]];
    }
  }
  const ordered = new NDArray({ data, dtype, shape: source.shape });
  return axis === last ? ordered : moveAxis(ordered, last, axis);
}

function compare(a: Scalar, b: Scalar, descending = false): number {
  if (Number.isNaN(a)) return Number.isNaN(b) ? 0 : 1;
  if (Number.isNaN(b)) return -1;
  const order = a < b ? -1 : a > b ? 1 : 0;
  return descending ? -order : order;
}
