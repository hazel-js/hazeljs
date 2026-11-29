import { betainc, betaincinv, gammaln } from '../special';
import { nextOpen01, resolveRng, sampleSize } from './rng';
import type { SampleOptions } from './types';

function parse(a: number, b: number): [number, number] {
  if (!(a > 0) || !(b > 0)) throw new Error('beta a,b must be > 0');
  return [a, b];
}

export const beta = {
  pdf(x: number, a: number, b: number): number {
    const [aa, bb] = parse(a, b);
    if (x < 0 || x > 1) return 0;
    return Math.exp(
      (aa - 1) * Math.log(x) +
        (bb - 1) * Math.log(1 - x) -
        (gammaln(aa) + gammaln(bb) - gammaln(aa + bb))
    );
  },

  logPdf(x: number, a: number, b: number): number {
    const p = beta.pdf(x, a, b);
    return p === 0 ? -Infinity : Math.log(p);
  },

  cdf(x: number, a: number, b: number): number {
    parse(a, b);
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    return betainc(x, a, b);
  },

  sf(x: number, a: number, b: number): number {
    return 1 - beta.cdf(x, a, b);
  },

  ppf(p: number, a: number, b: number): number {
    parse(a, b);
    if (!(p >= 0 && p <= 1)) return NaN;
    return betaincinv(p, a, b);
  },

  mean(a: number, b: number): number {
    const [aa, bb] = parse(a, b);
    return aa / (aa + bb);
  },

  variance(a: number, b: number): number {
    const [aa, bb] = parse(a, b);
    const s = aa + bb;
    return (aa * bb) / (s * s * (s + 1));
  },

  sample(a: number, b: number, opts?: SampleOptions): Float64Array {
    if (typeof b === 'object') {
      opts = b as SampleOptions;
      b = 1;
    }
    const n = sampleSize(opts);
    const rng = resolveRng(opts);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = beta.ppf(nextOpen01(rng), a, b as number);
    return out;
  },
};
