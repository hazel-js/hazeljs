import { DTypeError } from '../errors';

export type DType =
  | 'bool'
  | 'int8'
  | 'uint8'
  | 'int16'
  | 'uint16'
  | 'int32'
  | 'uint32'
  | 'int64'
  | 'uint64'
  | 'float32'
  | 'float64';

export type NumericTypedArray =
  | Uint8Array
  | Int8Array
  | Uint16Array
  | Int16Array
  | Uint32Array
  | Int32Array
  | BigInt64Array
  | BigUint64Array
  | Float32Array
  | Float64Array;

export type Scalar = number | boolean | bigint;

const BYTE_SIZES: Record<DType, number> = {
  bool: 1,
  int8: 1,
  uint8: 1,
  int16: 2,
  uint16: 2,
  int32: 4,
  uint32: 4,
  int64: 8,
  uint64: 8,
  float32: 4,
  float64: 8,
};

const FLOAT_DTYPES: ReadonlySet<DType> = new Set(['float32', 'float64']);
const BIGINT_DTYPES: ReadonlySet<DType> = new Set(['int64', 'uint64']);

export function isFloatDtype(dtype: DType): boolean {
  return FLOAT_DTYPES.has(dtype);
}

export function isBigIntDtype(dtype: DType): boolean {
  return BIGINT_DTYPES.has(dtype);
}

export function itemsize(dtype: DType): number {
  return BYTE_SIZES[dtype];
}

export function isDType(value: string): value is DType {
  return Object.prototype.hasOwnProperty.call(BYTE_SIZES, value);
}

export function createTypedArray(dtype: DType, length: number): NumericTypedArray {
  switch (dtype) {
    case 'bool':
    case 'uint8':
      return new Uint8Array(length);
    case 'int8':
      return new Int8Array(length);
    case 'uint16':
      return new Uint16Array(length);
    case 'int16':
      return new Int16Array(length);
    case 'uint32':
      return new Uint32Array(length);
    case 'int32':
      return new Int32Array(length);
    case 'int64':
      return new BigInt64Array(length);
    case 'uint64':
      return new BigUint64Array(length);
    case 'float32':
      return new Float32Array(length);
    case 'float64':
      return new Float64Array(length);
    default:
      throw new DTypeError(`Unsupported dtype: ${dtype as string}`);
  }
}

export function dtypeFromTypedArray(data: ArrayBufferView): DType {
  if (data instanceof Float64Array) return 'float64';
  if (data instanceof Float32Array) return 'float32';
  if (data instanceof Int8Array) return 'int8';
  if (data instanceof Uint8Array) return 'uint8';
  if (data instanceof Int16Array) return 'int16';
  if (data instanceof Uint16Array) return 'uint16';
  if (data instanceof Int32Array) return 'int32';
  if (data instanceof Uint32Array) return 'uint32';
  if (data instanceof BigInt64Array) return 'int64';
  if (data instanceof BigUint64Array) return 'uint64';
  throw new DTypeError(`Unsupported TypedArray: ${data.constructor.name}`);
}

/** NumPy-like promotion for binary ops. */
export function promoteDtypes(a: DType, b: DType): DType {
  if (a === b) return a;
  const rank: DType[] = [
    'bool',
    'int8',
    'uint8',
    'int16',
    'uint16',
    'int32',
    'uint32',
    'int64',
    'uint64',
    'float32',
    'float64',
  ];
  const ia = rank.indexOf(a);
  const ib = rank.indexOf(b);
  if (ia < 0 || ib < 0) throw new DTypeError('Unknown dtype in promotion', [a, b]);

  if (FLOAT_DTYPES.has(a) || FLOAT_DTYPES.has(b)) {
    if (a === 'float64' || b === 'float64') return 'float64';
    return 'float32';
  }

  if (BIGINT_DTYPES.has(a) || BIGINT_DTYPES.has(b)) {
    if (
      (a === 'uint64' || b === 'uint64') &&
      (a === 'int64' || b === 'int64' || !BIGINT_DTYPES.has(a) || !BIGINT_DTYPES.has(b))
    ) {
      // Prefer float64 when mixing signed/unsigned 64 or int64 with non-bigint
      if ((a === 'uint64' && b === 'int64') || (a === 'int64' && b === 'uint64')) {
        throw new DTypeError('Cannot promote int64 with uint64', [a, b]);
      }
      if (BIGINT_DTYPES.has(a) !== BIGINT_DTYPES.has(b)) return 'float64';
    }
    return ia > ib ? a : b;
  }

  return ia > ib ? a : b;
}

export function coerceScalar(value: Scalar, dtype: DType): number | bigint {
  if (BIGINT_DTYPES.has(dtype)) {
    if (typeof value === 'bigint') return value;
    if (typeof value === 'boolean') return value ? 1n : 0n;
    if (!Number.isFinite(value as number)) {
      throw new DTypeError(`Cannot convert ${String(value)} to ${dtype}`);
    }
    return BigInt(Math.trunc(value as number));
  }
  if (typeof value === 'bigint') {
    const n = dtype === 'float32' ? Math.fround(Number(value)) : Number(value);
    if (!Number.isFinite(n) || value !== BigInt(n)) {
      throw new DTypeError(`Cannot convert bigint ${value} to ${dtype} without precision loss`);
    }
    return n;
  }
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}

export function defaultDtypeFromValue(value: unknown): DType {
  if (typeof value === 'boolean') return 'bool';
  if (typeof value === 'bigint') return 'int64';
  if (typeof value === 'number') {
    return Number.isInteger(value) ? 'float64' : 'float64';
  }
  return 'float64';
}
