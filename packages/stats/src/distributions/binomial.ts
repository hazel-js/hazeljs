import { betainc } from '../special';
import { nextOpen01, resolveRng, sampleSize } from './rng';
import type { SampleOptions } from './types';

function parse(n: number, p: number): [number, number] {
  if (!(Number.isInteger(n) && n >= 0))
    throw new Error('binomial n must be a non-negative integer');
  if (!(p >= 0 && p <= 1)) throw new Error('binomial p must be in [0,1]');
  return [n, p];
}

function logBinomCoeff(n: number, k: number): number {
  if (k < 0 || k > n) return -Infinity;
  let s = 0;
  const kk = Math.min(k, n - k);
  for (let i = 1; i <= kk; i++) {
    s += Math.log(n - kk + i) - Math.log(i);
  }
  return s;
}

export const binomial = {
  pmf(k: number, n: number, p: number): number {
    parse(n, p);
    if (!Number.isInteger(k) || k < 0 || k > n) return 0;
    if (p === 0) return k === 0 ? 1 : 0;
    if (p === 1) return k === n ? 1 : 0;
    return Math.exp(logBinomCoeff(n, k) + k * Math.log(p) + (n - k) * Math.log(1 - p));
  },

  logPmf(k: number, n: number, p: number): number {
    const v = binomial.pmf(k, n, p);
    return v === 0 ? -Infinity : Math.log(v);
  },

  /** Regularized incomplete beta relation: F(k;n,p) = I_{1-p}(n-k, k+1). */
  cdf(k: number, n: number, p: number): number {
    parse(n, p);
    if (k < 0) return 0;
    k = Math.floor(k);
    if (k >= n) return 1;
    return betainc(1 - p, n - k, k + 1);
  },

  sf(k: number, n: number, p: number): number {
    return 1 - binomial.cdf(k, n, p);
  },

  ppf(q: number, n: number, p: number): number {
    parse(n, p);
    if (!(q >= 0 && q <= 1)) return NaN;
    if (q === 0) return 0;
    if (q === 1) return n;
    let lo = 0;
    let hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (binomial.cdf(mid, n, p) >= q) hi = mid;
      else lo = mid + 1;
    }
    return lo;
  },

  mean(n: number, p: number): number {
    parse(n, p);
    return n * p;
  },

  variance(n: number, p: number): number {
    parse(n, p);
    return n * p * (1 - p);
  },

  sample(n: number, p: number, opts?: SampleOptions): Float64Array {
    if (typeof p === 'object') {
      opts = p as SampleOptions;
      p = 0.5;
    }
    const size = sampleSize(opts);
    const rng = resolveRng(opts);
    const out = new Float64Array(size);
    for (let i = 0; i < size; i++) out[i] = binomial.ppf(nextOpen01(rng), n, p as number);
    return out;
  },
};
