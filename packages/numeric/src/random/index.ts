/**
 * Seeded PRNG (mulberry32). NOT cryptographically secure.
 */
import '../ndarray-methods';
import { createTypedArray } from '../core/dtype';
import { NDArray } from '../core/ndarray';
import { normalizeShape, shapeSize } from '../core/shape';
import { ShapeError } from '../errors';

function mulberry32(a: number): () => number {
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type GeneratorState = { seed: number; counter: number };

export class RandomGenerator {
  private seed: number;
  private counter = 0;
  private next: () => number;

  constructor(opts?: { seed?: number }) {
    this.seed = opts?.seed ?? 0x5eedf00d;
    this.next = mulberry32(this.seed >>> 0);
  }

  state(): GeneratorState {
    return { seed: this.seed, counter: this.counter };
  }

  private u(): number {
    this.counter++;
    return this.next();
  }

  uniform(opts: { shape: number | readonly number[]; low?: number; high?: number }): NDArray {
    const shape = normalizeShape(opts.shape);
    const low = opts.low ?? 0;
    const high = opts.high ?? 1;
    const n = shapeSize(shape);
    const data = createTypedArray('float64', n);
    for (let i = 0; i < n; i++) (data as Float64Array)[i] = low + (high - low) * this.u();
    return new NDArray({ data, shape, dtype: 'float64' });
  }

  normal(opts: { shape: number | readonly number[]; mean?: number; std?: number }): NDArray {
    const mean = opts.mean ?? 0;
    const std = opts.std ?? 1;
    const shape = normalizeShape(opts.shape);
    const n = shapeSize(shape);
    const data = createTypedArray('float64', n);
    for (let i = 0; i < n; i += 2) {
      const u1 = Math.max(this.u(), 1e-12);
      const u2 = this.u();
      const r = Math.sqrt(-2 * Math.log(u1));
      const theta = 2 * Math.PI * u2;
      data[i] = mean + std * r * Math.cos(theta);
      if (i + 1 < n) data[i + 1] = mean + std * r * Math.sin(theta);
    }
    return new NDArray({ data, shape, dtype: 'float64' });
  }

  integers(opts: { low: number; high: number; shape: number | readonly number[] }): NDArray {
    const shape = normalizeShape(opts.shape);
    const n = shapeSize(shape);
    const data = createTypedArray('int32', n);
    const span = opts.high - opts.low;
    if (span <= 0) throw new ShapeError('integers requires high > low');
    for (let i = 0; i < n; i++) (data as Int32Array)[i] = opts.low + Math.floor(this.u() * span);
    return new NDArray({ data, shape, dtype: 'int32' });
  }

  permutation(n: number): NDArray {
    const data = createTypedArray('int32', n);
    for (let i = 0; i < n; i++) (data as Int32Array)[i] = i;
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(this.u() * (i + 1));
      const tmp = (data as Int32Array)[i];
      (data as Int32Array)[i] = (data as Int32Array)[j];
      (data as Int32Array)[j] = tmp;
    }
    return new NDArray({ data, shape: [n], dtype: 'int32' });
  }

  shuffle(a: NDArray): NDArray {
    const out = a.ravel().copy();
    const n = out.size;
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(this.u() * (i + 1));
      const vi = out.get(i);
      out.set([i], out.get(j) as never);
      out.set([j], vi as never);
    }
    return n === 0 ? out : out.reshape(...a.shape);
  }

  choice(a: NDArray, opts?: { size?: number; replace?: boolean }): NDArray {
    const flat = a.ravel();
    const size = opts?.size ?? 1;
    const replace = opts?.replace !== false;
    const data = createTypedArray(a.dtype, size);
    if (!replace && size > flat.size)
      throw new ShapeError('Cannot choose more than population without replacement');
    if (replace) {
      for (let i = 0; i < size; i++) {
        const j = Math.floor(this.u() * flat.size);
        (data as { [k: number]: number | bigint })[i] = flat.get(j) as never;
      }
    } else {
      const perm = this.permutation(flat.size);
      for (let i = 0; i < size; i++) {
        (data as { [k: number]: number | bigint })[i] = flat.get(Number(perm.get(i))) as never;
      }
    }
    return new NDArray({ data, shape: [size], dtype: a.dtype });
  }
}

export function createGenerator(opts?: { seed?: number }): RandomGenerator {
  return new RandomGenerator(opts);
}

export const random = {
  createGenerator,
  uniform(opts: {
    shape: number | readonly number[];
    low?: number;
    high?: number;
    seed?: number;
  }): NDArray {
    return new RandomGenerator({ seed: opts.seed ?? 42 }).uniform(opts);
  },
  normal(opts: {
    shape: number | readonly number[];
    mean?: number;
    std?: number;
    seed?: number;
  }): NDArray {
    return new RandomGenerator({ seed: opts.seed ?? 42 }).normal(opts);
  },
};
