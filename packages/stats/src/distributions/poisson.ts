import { gammaincc } from '../special';
import { nextOpen01, resolveRng, sampleSize } from './rng';
import type { SampleOptions } from './types';

function parse(mu: number): number {
  if (!(mu >= 0)) throw new Error('poisson mu must be >= 0');
  return mu;
}

export const poisson = {
  pmf(k: number, mu: number): number {
    parse(mu);
    if (!Number.isInteger(k) || k < 0) return 0;
    if (mu === 0) return k === 0 ? 1 : 0;
    let logP = -mu + k * Math.log(mu);
    for (let i = 2; i <= k; i++) logP -= Math.log(i);
    return Math.exp(logP);
  },

  logPmf(k: number, mu: number): number {
    const v = poisson.pmf(k, mu);
    return v === 0 ? -Infinity : Math.log(v);
  },

  /** P(X ≤ k) = Q(k+1, μ) = gammaincc(k+1, μ). */
  cdf(k: number, mu: number): number {
    parse(mu);
    if (k < 0) return 0;
    k = Math.floor(k);
    return gammaincc(k + 1, mu);
  },

  sf(k: number, mu: number): number {
    return 1 - poisson.cdf(k, mu);
  },

  ppf(q: number, mu: number): number {
    parse(mu);
    if (!(q >= 0 && q <= 1)) return NaN;
    if (q === 0) return 0;
    if (q === 1) return Infinity;
    // Search upper bound
    let hi = Math.max(1, Math.ceil(mu + 10 * Math.sqrt(mu + 1)));
    while (poisson.cdf(hi, mu) < q) hi *= 2;
    let lo = 0;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (poisson.cdf(mid, mu) >= q) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  },

  mean(mu: number): number {
    return parse(mu);
  },

  variance(mu: number): number {
    return parse(mu);
  },

  sample(mu: number, opts?: SampleOptions): Float64Array {
    if (typeof mu === 'object') {
      opts = mu as SampleOptions;
      mu = 1;
    }
    const n = sampleSize(opts);
    const rng = resolveRng(opts);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = poisson.ppf(nextOpen01(rng), mu as number);
    return out;
  },
};
