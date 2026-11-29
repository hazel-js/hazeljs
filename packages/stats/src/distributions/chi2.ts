import { gammainc, gammaincinv, gammaln } from '../special';
import { nextOpen01, resolveRng, sampleSize } from './rng';
import type { SampleOptions } from './types';

function parseDf(df: number): number {
  if (!(df > 0)) throw new Error('chi2 df must be > 0');
  return df;
}

export const chi2 = {
  pdf(x: number, df: number): number {
    const k = parseDf(df);
    if (x < 0) return 0;
    if (x === 0 && k < 2) return Infinity;
    return Math.exp(-0.5 * x + (k / 2 - 1) * Math.log(x) - (k / 2) * Math.log(2) - gammaln(k / 2));
  },

  logPdf(x: number, df: number): number {
    const p = chi2.pdf(x, df);
    return p === 0 ? -Infinity : Math.log(p);
  },

  cdf(x: number, df: number): number {
    const k = parseDf(df);
    if (x <= 0) return 0;
    return gammainc(k / 2, x / 2);
  },

  sf(x: number, df: number): number {
    return 1 - chi2.cdf(x, df);
  },

  ppf(p: number, df: number): number {
    const k = parseDf(df);
    if (!(p >= 0 && p <= 1)) return NaN;
    if (p === 0) return 0;
    if (p === 1) return Infinity;
    return 2 * gammaincinv(k / 2, p);
  },

  mean(df: number): number {
    return parseDf(df);
  },

  variance(df: number): number {
    return 2 * parseDf(df);
  },

  sample(df: number, opts?: SampleOptions): Float64Array {
    if (typeof df === 'object') {
      opts = df as SampleOptions;
      df = 1;
    }
    const n = sampleSize(opts);
    const rng = resolveRng(opts);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = chi2.ppf(nextOpen01(rng), df as number);
    return out;
  },
};
