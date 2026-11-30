import { createGenerator, type RandomGenerator } from '@hazeljs/numeric';
import type { SampleOptions } from './types';

export function resolveRng(opts?: SampleOptions): RandomGenerator {
  if (opts?.rng) return opts.rng;
  return createGenerator({ seed: opts?.seed ?? Date.now() });
}

export function sampleSize(opts?: SampleOptions): number {
  return opts?.size ?? 1;
}

/** Uniform (0,1) open interval via Numeric RandomGenerator. */
export function nextOpen01(rng: RandomGenerator): number {
  let u = Number(rng.uniform({ shape: 1 }).get(0));
  while (u <= 0 || u >= 1) {
    u = Number(rng.uniform({ shape: 1 }).get(0));
  }
  return u;
}
