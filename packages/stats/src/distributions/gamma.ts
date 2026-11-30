import { gammainc, gammaincinv, gammaln } from '../special';
import { nextOpen01, resolveRng, sampleSize } from './rng';
import type { SampleOptions } from './types';

/**
 * Gamma distribution parameterized by shape `a` and scale `theta` (default 1).
 * Rate parameterization: rate = 1/scale.
 * Exponential is gamma(a=1, scale).
 */
function parse(a: number, scale = 1): [number, number] {
  if (!(a > 0) || !(scale > 0)) throw new Error('gamma shape and scale must be > 0');
  return [a, scale];
}

export const gamma = {
  pdf(x: number, a: number, scale = 1): number {
    const [shape, theta] = parse(a, scale);
    if (x < 0) return 0;
    return Math.exp(
      -x / theta + (shape - 1) * Math.log(x) - shape * Math.log(theta) - gammaln(shape)
    );
  },

  logPdf(x: number, a: number, scale = 1): number {
    const p = gamma.pdf(x, a, scale);
    return p === 0 ? -Infinity : Math.log(p);
  },

  cdf(x: number, a: number, scale = 1): number {
    const [shape, theta] = parse(a, scale);
    if (x <= 0) return 0;
    return gammainc(shape, x / theta);
  },

  sf(x: number, a: number, scale = 1): number {
    return 1 - gamma.cdf(x, a, scale);
  },

  ppf(p: number, a: number, scale = 1): number {
    const [shape, theta] = parse(a, scale);
    if (!(p >= 0 && p <= 1)) return NaN;
    if (p === 0) return 0;
    if (p === 1) return Infinity;
    return theta * gammaincinv(shape, p);
  },

  mean(a: number, scale = 1): number {
    const [shape, theta] = parse(a, scale);
    return shape * theta;
  },

  variance(a: number, scale = 1): number {
    const [shape, theta] = parse(a, scale);
    return shape * theta * theta;
  },

  sample(
    a: number,
    scaleOrOpts: number | SampleOptions = 1,
    maybeOpts?: SampleOptions
  ): Float64Array {
    let scale = 1;
    let opts: SampleOptions | undefined;
    if (typeof scaleOrOpts === 'object') {
      opts = scaleOrOpts;
    } else {
      scale = scaleOrOpts;
      opts = maybeOpts;
    }
    const n = sampleSize(opts);
    const rng = resolveRng(opts);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = gamma.ppf(nextOpen01(rng), a, scale);
    return out;
  },
};

/** Exponential(scale) ≡ Gamma(1, scale). Rate λ = 1/scale. */
export const exponential = {
  pdf(x: number, scale = 1): number {
    return gamma.pdf(x, 1, scale);
  },
  logPdf(x: number, scale = 1): number {
    return gamma.logPdf(x, 1, scale);
  },
  cdf(x: number, scale = 1): number {
    return gamma.cdf(x, 1, scale);
  },
  sf(x: number, scale = 1): number {
    return gamma.sf(x, 1, scale);
  },
  ppf(p: number, scale = 1): number {
    return gamma.ppf(p, 1, scale);
  },
  mean(scale = 1): number {
    return scale;
  },
  variance(scale = 1): number {
    return scale * scale;
  },
  sample(scaleOrOpts: number | SampleOptions = 1, maybeOpts?: SampleOptions): Float64Array {
    if (typeof scaleOrOpts === 'object') return gamma.sample(1, 1, scaleOrOpts);
    return gamma.sample(1, scaleOrOpts, maybeOpts);
  },
};
