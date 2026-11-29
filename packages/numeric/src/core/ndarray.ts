import {
  coerceScalar,
  createTypedArray,
  itemsize,
  type DType,
  type NumericTypedArray,
  type Scalar,
} from './dtype';
import { normalizeAxes, normalizeAxis, normalizeShape, shapeSize } from './shape';
import { flatIndex, isContiguous, rowMajorStrides } from './strides';
import { DTypeError, ShapeError } from '../errors';

export type NDArrayData = NumericTypedArray;

export class NDArray {
  readonly data: NDArrayData;
  readonly shape: readonly number[];
  readonly strides: readonly number[];
  readonly dtype: DType;
  readonly offset: number;
  readonly ownsData: boolean;

  constructor(opts: {
    data: NDArrayData;
    shape: readonly number[];
    strides?: readonly number[];
    dtype: DType;
    offset?: number;
    ownsData?: boolean;
  }) {
    this.data = opts.data;
    this.shape = Object.freeze([...opts.shape]);
    this.strides = Object.freeze([...(opts.strides ?? rowMajorStrides(opts.shape))]);
    this.dtype = opts.dtype;
    this.offset = opts.offset ?? 0;
    this.ownsData = opts.ownsData ?? true;
  }

  get ndim(): number {
    return this.shape.length;
  }

  get size(): number {
    return shapeSize(this.shape);
  }

  get nbytes(): number {
    return this.size * itemsize(this.dtype);
  }

  get T(): NDArray {
    return this.transpose();
  }

  get isContiguous(): boolean {
    return isContiguous(this.shape, this.strides, this.offset);
  }

  /** Read a single element by multi-index (supports negative indices). */
  get(...indices: number[]): Scalar {
    if (indices.length !== this.ndim) {
      throw new ShapeError(`Expected ${this.ndim} indices, got ${indices.length}`);
    }
    const norm = indices.map((idx, i) => {
      const d = this.shape[i];
      const n = idx < 0 ? idx + d : idx;
      if (!Number.isInteger(n) || n < 0 || n >= d)
        throw new ShapeError(`Index ${idx} out of bounds for axis ${i} size ${d}`);
      return n;
    });
    const flat = flatIndex(norm, this.strides, this.offset);
    const v = this.data[flat];
    if (this.dtype === 'bool') return Boolean(v);
    return v as Scalar;
  }

  set(indices: readonly number[], value: Scalar): void {
    if (indices.length !== this.ndim) {
      throw new ShapeError(`Expected ${this.ndim} indices, got ${indices.length}`);
    }
    const norm = indices.map((idx, i) => {
      const d = this.shape[i];
      const n = idx < 0 ? idx + d : idx;
      if (!Number.isInteger(n) || n < 0 || n >= d)
        throw new ShapeError(`Index ${idx} out of bounds for axis ${i} size ${d}`);
      return n;
    });
    const flat = flatIndex(norm, this.strides, this.offset);
    (this.data as { [k: number]: number | bigint })[flat] = coerceScalar(
      value,
      this.dtype
    ) as never;
  }

  copy(): NDArray {
    if (this.isContiguous && this.offset === 0 && this.size === this.data.length) {
      const data = createTypedArray(this.dtype, this.size);
      data.set(this.data as never);
      return new NDArray({ data, shape: this.shape, dtype: this.dtype, ownsData: true });
    }
    return this.astype(this.dtype, true);
  }

  astype(dtype: DType, copy = true): NDArray {
    if (dtype === this.dtype && !copy && this.isContiguous && this.offset === 0) return this;
    const out = createTypedArray(dtype, this.size);
    let i = 0;
    for (const v of this.values()) {
      (out as { [index: number]: number | bigint })[i++] = coerceScalar(v, dtype);
    }
    return new NDArray({ data: out, shape: this.shape, dtype, ownsData: true });
  }

  /** Iterate elements in C-order. */
  *values(): Generator<Scalar> {
    if (this.size === 0) return;
    if (this.isContiguous) {
      const end = this.offset + this.size;
      for (let i = this.offset; i < end; i++) {
        const v = this.data[i];
        yield this.dtype === 'bool' ? Boolean(v) : (v as Scalar);
      }
      return;
    }
    const idx = new Array(this.ndim).fill(0);
    for (let n = 0; n < this.size; n++) {
      yield this.get(...idx);
      for (let ax = this.ndim - 1; ax >= 0; ax--) {
        idx[ax]++;
        if (idx[ax] < this.shape[ax]) break;
        idx[ax] = 0;
      }
    }
  }

  toTypedArray(): NumericTypedArray {
    if (this.isContiguous && this.offset === 0 && this.size === this.data.length) return this.data;
    const out = createTypedArray(this.dtype, this.size);
    let i = 0;
    for (const v of this.values()) {
      (out as { [k: number]: number | bigint })[i++] = coerceScalar(v, this.dtype) as never;
    }
    return out;
  }

  toArray(): unknown {
    if (this.ndim === 0) return this.get();
    const build = (dim: number, indices: number[]): unknown => {
      if (dim === this.ndim) return this.get(...indices);
      const row: unknown[] = [];
      for (let i = 0; i < this.shape[dim]; i++) {
        indices[dim] = i;
        row.push(build(dim + 1, indices));
      }
      return row;
    };
    return build(0, new Array(this.ndim).fill(0));
  }

  tolist(): unknown {
    return this.toArray();
  }

  /** Extract the only element, a flat index, or one index per axis. */
  item(...indices: number[]): Scalar {
    if (indices.length === 0) {
      if (this.size !== 1) throw new ShapeError('item() without an index requires one element');
      return this.get(...new Array<number>(this.ndim).fill(0));
    }
    if (indices.length !== 1 || this.ndim === 1) return this.get(...indices);

    const size = this.size;
    const index = indices[0];
    let flat = index < 0 ? index + size : index;
    if (!Number.isInteger(flat) || flat < 0 || flat >= size) {
      throw new ShapeError(`Flat index ${index} out of bounds for size ${size}`);
    }
    const coords = new Array<number>(this.ndim);
    for (let axis = this.ndim - 1; axis >= 0; axis--) {
      coords[axis] = flat % this.shape[axis];
      flat = Math.floor(flat / this.shape[axis]);
    }
    return this.get(...coords);
  }

  reshape(shape: readonly number[]): NDArray;
  reshape(...shape: number[]): NDArray;
  reshape(...shape: [readonly number[]] | number[]): NDArray {
    const flat = typeof shape[0] === 'object' ? [...shape[0]] : (shape as number[]);
    const inferred = flat.indexOf(-1);
    if (inferred !== -1) {
      const known = shapeSize(normalizeShape(flat.filter((_, index) => index !== inferred)));
      if (known === 0 || this.size % known !== 0) {
        throw new ShapeError(`Cannot reshape size ${this.size} to [${flat}]`);
      }
      flat[inferred] = this.size / known;
    }
    normalizeShape(flat);
    const size = shapeSize(flat);
    if (size !== this.size) throw new ShapeError(`Cannot reshape size ${this.size} to [${flat}]`);
    if (!this.isContiguous) {
      return this.copy().reshape(...flat);
    }
    return new NDArray({
      data: this.data,
      shape: flat,
      dtype: this.dtype,
      offset: this.offset,
      ownsData: false,
    });
  }

  flatten(): NDArray {
    return this.reshape(this.size).copy();
  }

  ravel(): NDArray {
    if (this.isContiguous) {
      return new NDArray({
        data: this.data,
        shape: [this.size],
        dtype: this.dtype,
        offset: this.offset,
        ownsData: false,
      });
    }
    return this.flatten();
  }

  transpose(...axes: number[]): NDArray {
    if (axes.length === 0) {
      axes = Array.from({ length: this.ndim }, (_, i) => this.ndim - 1 - i);
    }
    if (axes.length !== this.ndim) throw new ShapeError('transpose axes length mismatch');
    axes = axes.map((axis) => normalizeAxis(axis, this.ndim));
    const seen = new Set(axes);
    if (seen.size !== this.ndim) throw new ShapeError('Invalid transpose axes');
    const shape = axes.map((a) => this.shape[a]);
    const strides = axes.map((a) => this.strides[a]);
    return new NDArray({
      data: this.data,
      shape,
      strides,
      dtype: this.dtype,
      offset: this.offset,
      ownsData: false,
    });
  }

  squeeze(axis?: number | readonly number[]): NDArray {
    const axes =
      axis === undefined
        ? this.shape.flatMap((size, i) => (size === 1 ? [i] : []))
        : normalizeAxes(axis, this.ndim);
    for (const i of axes) {
      if (this.shape[i] !== 1) throw new ShapeError(`Cannot squeeze axis ${i}`);
    }
    const drop = new Set(axes);
    const shape = this.shape.filter((_, i) => !drop.has(i));
    const strides = this.strides.filter((_, i) => !drop.has(i));
    return new NDArray({
      data: this.data,
      shape,
      strides,
      dtype: this.dtype,
      offset: this.offset,
      ownsData: false,
    });
  }

  // Bound later via prototype to avoid circular imports in creation/ops
}

export function assertNDArray(x: unknown, name = 'value'): asserts x is NDArray {
  if (!(x instanceof NDArray)) throw new DTypeError(`${name} must be an NDArray`);
}
