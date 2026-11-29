import { betainc, betaincinv, gammaln } from '../special';
import { nextOpen01, resolveRng, sampleSize } from './rng';
import type { SampleOptions } from './types';
import type { Alternative } from '../core/types';

function parseDf(df: number): number {
  if (!(df > 0)) throw new Error('student-t df must be > 0');
  return df;
}

export const studentt = {
  pdf(x: number, df: number, loc = 0, scale = 1): number {
    const v = parseDf(df);
    if (!(scale > 0)) throw new Error('scale must be > 0');
    const z = (x - loc) / scale;
    const c = Math.exp(gammaln((v + 1) / 2) - gammaln(v / 2)) / (Math.sqrt(v * Math.PI) * scale);
    return c * Math.pow(1 + (z * z) / v, -(v + 1) / 2);
  },

  logPdf(x: number, df: number, loc = 0, scale = 1): number {
    return Math.log(studentt.pdf(x, df, loc, scale));
  },

  cdf(x: number, df: number, loc = 0, scale = 1): number {
    const v = parseDf(df);
    if (!(scale > 0)) throw new Error('scale must be > 0');
    const z = (x - loc) / scale;
    const t = v / (v + z * z);
    if (z >= 0) {
      return 1 - 0.5 * betainc(t, v / 2, 0.5);
    }
    return 0.5 * betainc(t, v / 2, 0.5);
  },

  sf(x: number, df: number, loc = 0, scale = 1): number {
    return studentt.cdf(-x, df, -loc, scale);
  },

  ppf(p: number, df: number, loc = 0, scale = 1): number {
    const v = parseDf(df);
    if (!(scale > 0)) throw new Error('scale must be > 0');
    if (!(p >= 0 && p <= 1)) return NaN;
    if (p === 0) return -Infinity;
    if (p === 1) return Infinity;
    if (p === 0.5) return loc;
    const twoTail = p > 0.5 ? 2 * (1 - p) : 2 * p;
    const t = betaincinv(twoTail, v / 2, 0.5);
    const x = Math.sqrt((v * (1 - t)) / t);
    return loc + scale * (p > 0.5 ? x : -x);
  },

  mean(df: number, loc = 0): number {
    parseDf(df);
    return df > 1 ? loc : NaN;
  },

  variance(df: number, _loc = 0, scale = 1): number {
    const v = parseDf(df);
    if (v > 2) return (scale * scale * v) / (v - 2);
    return NaN;
  },

  sample(df: number, loc = 0, scale = 1, opts?: SampleOptions): Float64Array {
    if (typeof loc === 'object') {
      opts = loc as SampleOptions;
      loc = 0;
      scale = 1;
    } else if (typeof scale === 'object') {
      opts = scale as SampleOptions;
      scale = 1;
    }
    const n = sampleSize(opts);
    const rng = resolveRng(opts);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = studentt.ppf(nextOpen01(rng), df, loc as number, scale as number);
    }
    return out;
  },
};

export function studentTPValue(statistic: number, df: number, alternative: Alternative): number {
  if (alternative === 'two-sided') return 2 * studentt.sf(Math.abs(statistic), df);
  return alternative === 'greater' ? studentt.sf(statistic, df) : studentt.cdf(statistic, df);
}
