import { betainc, betaincinv, gammaln } from '../special';
import { nextOpen01, resolveRng, sampleSize } from './rng';
import type { SampleOptions } from './types';

function parse(dfn: number, dfd: number): [number, number] {
  if (!(dfn > 0) || !(dfd > 0)) throw new Error('F df must be > 0');
  return [dfn, dfd];
}

export const f = {
  pdf(x: number, dfn: number, dfd: number): number {
    const [n, d] = parse(dfn, dfd);
    if (x < 0) return 0;
    const a = n / 2;
    const b = d / 2;
    return Math.exp(
      a * Math.log(n) +
        b * Math.log(d) -
        ((n + d) / 2) * Math.log(n * x + d) +
        (a - 1) * Math.log(Math.max(x, Number.MIN_VALUE)) -
        gammaln(a) -
        gammaln(b) +
        gammaln(a + b)
    );
  },

  logPdf(x: number, dfn: number, dfd: number): number {
    const p = f.pdf(x, dfn, dfd);
    return p === 0 ? -Infinity : Math.log(p);
  },

  cdf(x: number, dfn: number, dfd: number): number {
    const [n, d] = parse(dfn, dfd);
    if (x <= 0) return 0;
    return betainc((n * x) / (n * x + d), n / 2, d / 2);
  },

  sf(x: number, dfn: number, dfd: number): number {
    const [n, d] = parse(dfn, dfd);
    if (x <= 0) return 1;
    return betainc(1 / (1 + (x / d) * n), d / 2, n / 2);
  },

  ppf(p: number, dfn: number, dfd: number): number {
    const [n, d] = parse(dfn, dfd);
    if (!(p >= 0 && p <= 1)) return NaN;
    if (p === 0) return 0;
    if (p === 1) return Infinity;
    const y = betaincinv(p, n / 2, d / 2);
    return (d * y) / (n * (1 - y));
  },

  mean(dfn: number, dfd: number): number {
    parse(dfn, dfd);
    return dfd > 2 ? dfd / (dfd - 2) : NaN;
  },

  variance(dfn: number, dfd: number): number {
    const [n, d] = parse(dfn, dfd);
    if (d <= 4) return NaN;
    return (2 * d * d * (n + d - 2)) / (n * (d - 2) * (d - 2) * (d - 4));
  },

  sample(dfn: number, dfd: number, opts?: SampleOptions): Float64Array {
    if (typeof dfd === 'object') {
      opts = dfd as SampleOptions;
      dfd = 1;
    }
    const nn = sampleSize(opts);
    const rng = resolveRng(opts);
    const out = new Float64Array(nn);
    for (let i = 0; i < nn; i++) out[i] = f.ppf(nextOpen01(rng), dfn, dfd as number);
    return out;
  },
};
