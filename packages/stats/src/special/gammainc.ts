import { gammaln } from './gammaln';

/**
 * Regularized lower incomplete gamma P(a,x) = γ(a,x)/Γ(a).
 * Series for x < a+1, continued fraction otherwise.
 */
export function gammainc(a: number, x: number, upper = false): number {
  if (!(a > 0) || !(x >= 0) || !Number.isFinite(a) || !Number.isFinite(x)) return NaN;
  if (x === 0) return upper ? 1 : 0;
  if (x < a + 1) {
    const lower = series(a, x);
    return upper ? 1 - lower : lower;
  }
  const tail = continuedFraction(a, x);
  return upper ? tail : 1 - tail;
}

export function gammaincc(a: number, x: number): number {
  return gammainc(a, x, true);
}

function series(a: number, x: number): number {
  const gln = gammaln(a);
  let ap = a;
  let sum = 1 / a;
  let del = sum;
  for (let n = 1; n <= 200; n++) {
    ap += 1;
    del *= x / ap;
    sum += del;
    if (Math.abs(del) < Math.abs(sum) * 1e-14) {
      return sum * Math.exp(-x + a * Math.log(x) - gln);
    }
  }
  return sum * Math.exp(-x + a * Math.log(x) - gln);
}

function continuedFraction(a: number, x: number): number {
  const gln = gammaln(a);
  let b = x + 1 - a;
  let c = 1 / 1e-30;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i <= 200; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = b + an / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - gln) * h;
}

/** Inverse of regularized lower incomplete gamma via Newton. */
export function gammaincinv(a: number, p: number): number {
  if (!(a > 0) || !(p >= 0 && p <= 1)) return NaN;
  if (p === 0) return 0;
  if (p === 1) return Infinity;

  // Initial guess (DiDonato & Morris style rough)
  let x: number;
  const y = -Math.log(1 - p);
  if (a > 1) {
    const ln = Math.log(p * Math.exp(gammaln(a)));
    x = Math.exp((ln + Math.log(a)) / a);
    if (!Number.isFinite(x) || x <= 0) x = a * y;
  } else {
    x = y;
  }

  for (let i = 0; i < 20; i++) {
    const f = gammainc(a, x) - p;
    if (Math.abs(f) < 1e-12) break;
    const dens = Math.exp(-x + (a - 1) * Math.log(x) - gammaln(a));
    if (!(dens > 0)) break;
    let step = f / dens;
    // Dampen large steps
    if (Math.abs(step) > x) step = Math.sign(step) * 0.5 * x;
    x -= step;
    if (x <= 0) x = 1e-16;
  }
  return x;
}
