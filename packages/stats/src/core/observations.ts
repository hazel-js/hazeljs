import { NDArray } from '@hazeljs/numeric';
import { ValidationError } from '../errors';
import type { ArrayInput, NanPolicy } from './types';

export function toFloat64Array(input: ArrayInput): Float64Array {
  if (input instanceof Float64Array) return input;
  if (input instanceof Float32Array) return Float64Array.from(input);
  if (Array.isArray(input)) {
    const out = new Float64Array(input.length);
    for (let i = 0; i < input.length; i++) out[i] = Number(input[i]);
    return out;
  }
  if (input instanceof NDArray) {
    const flat = input.ravel();
    const data = flat.data;
    if (data instanceof Float64Array && flat.offset === 0 && flat.size === data.length) {
      return data;
    }
    const out = new Float64Array(flat.size);
    for (let i = 0; i < flat.size; i++) out[i] = Number(flat.get(i));
    return out;
  }
  throw new ValidationError('Unsupported array input type');
}

export function applyNanPolicy(
  data: Float64Array,
  nanPolicy: NanPolicy = 'omit'
): { values: Float64Array; omitted: number; hasNan: boolean } {
  let hasNan = false;
  for (let i = 0; i < data.length; i++) {
    if (!Number.isFinite(data[i])) {
      hasNan = true;
      break;
    }
  }
  if (!hasNan) return { values: data, omitted: 0, hasNan: false };

  if (nanPolicy === 'raise') {
    throw new ValidationError('NaN/Inf values present and nanPolicy is "raise"');
  }
  if (nanPolicy === 'propagate') {
    return { values: data, omitted: 0, hasNan: true };
  }

  let count = 0;
  for (let i = 0; i < data.length; i++) {
    if (Number.isFinite(data[i])) count++;
  }
  const values = new Float64Array(count);
  let j = 0;
  for (let i = 0; i < data.length; i++) {
    if (Number.isFinite(data[i])) values[j++] = data[i]!;
  }
  return { values, omitted: data.length - count, hasNan: true };
}

export function requireMinLength(values: Float64Array, n: number, label = 'sample'): void {
  if (values.length < n) {
    throw new ValidationError(
      `${label} requires at least ${n} finite observations (got ${values.length})`
    );
  }
}
