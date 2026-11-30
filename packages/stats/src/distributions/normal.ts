import { erf, erfcinv } from '../special';
import { gammaincc } from '../special/gammainc';
import { nextOpen01, resolveRng, sampleSize } from './rng';
import type { SampleOptions } from './types';

function parseParams(loc = 0, scale = 1): [number, number] {
  if (!(scale > 0)) throw new Error('normal scale must be > 0');
  return [loc, scale];
}

export const normal = {
  pdf(x: number, loc = 0, scale = 1): number {
    const [m, s] = parseParams(loc, scale);
    const z = (x - m) / s;
    return Math.exp(-0.5 * z * z) / (s * Math.sqrt(2 * Math.PI));
  },

  logPdf(x: number, loc = 0, scale = 1): number {
    const [m, s] = parseParams(loc, scale);
    const z = (x - m) / s;
    return -0.5 * z * z - Math.log(s) - 0.5 * Math.log(2 * Math.PI);
  },

  cdf(x: number, loc = 0, scale = 1): number {
    const [m, s] = parseParams(loc, scale);
    return 0.5 * (1 + erf((x - m) / (s * Math.SQRT2)));
  },

  sf(x: number, loc = 0, scale = 1): number {
    const [m, s] = parseParams(loc, scale);
    const z = (x - m) / s;
    const exponent = (z / Math.SQRT2) ** 2;
    const tail = exponent === Infinity ? 0 : 0.5 * gammaincc(0.5, exponent);
    return z < 0 ? 1 - tail : tail;
  },

  ppf(p: number, loc = 0, scale = 1): number {
    const [m, s] = parseParams(loc, scale);
    if (!(p >= 0 && p <= 1)) return NaN;
    if (p === 0) return -Infinity;
    if (p === 1) return Infinity;
    if (p < 0.5) return m - s * Math.SQRT2 * erfcinv(2 * p);
    return m + s * Math.SQRT2 * erfcinv(2 * (1 - p));
  },

  mean(loc = 0): number {
    return loc;
  },

  variance(_loc = 0, scale = 1): number {
    return scale * scale;
  },

  sample(
    locOrOpts: number | SampleOptions = 0,
    scaleOrOpts: number | SampleOptions = 1,
    maybeOpts?: SampleOptions
  ): Float64Array {
    let loc = 0;
    let scale = 1;
    let opts: SampleOptions | undefined;
    if (typeof locOrOpts === 'object') {
      opts = locOrOpts;
    } else if (typeof scaleOrOpts === 'object') {
      loc = locOrOpts;
      opts = scaleOrOpts;
    } else {
      loc = locOrOpts;
      scale = scaleOrOpts;
      opts = maybeOpts;
    }
    const [m, s] = parseParams(loc, scale);
    const n = sampleSize(opts);
    const rng = resolveRng(opts);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i += 2) {
      const u1 = nextOpen01(rng);
      const u2 = nextOpen01(rng);
      const r = Math.sqrt(-2 * Math.log(u1));
      const theta = 2 * Math.PI * u2;
      out[i] = m + s * r * Math.cos(theta);
      if (i + 1 < n) out[i + 1] = m + s * r * Math.sin(theta);
    }
    return out;
  },
};
