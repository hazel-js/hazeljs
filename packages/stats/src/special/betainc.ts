import { gammaln } from './gammaln';

/**
 * Regularized incomplete beta Ix(a,b) via continued fraction (Lentz).
 */
export function betainc(x: number, a: number, b: number, upper = false): number {
  if (!(a > 0) || !(b > 0) || !Number.isFinite(x)) return NaN;
  if (x <= 0) return upper ? 1 : 0;
  if (x >= 1) return upper ? 0 : 1;

  const lbeta = gammaln(a) + gammaln(b) - gammaln(a + b);
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b - lbeta);

  let result: number;
  if (x < (a + 1) / (a + b + 2)) {
    result = (front * betacf(x, a, b)) / a;
  } else {
    result = 1 - (front * betacf(1 - x, b, a)) / b;
  }
  return upper ? 1 - result : result;
}

export function betaincc(x: number, a: number, b: number): number {
  return betainc(x, a, b, true);
}

function betacf(x: number, a: number, b: number): number {
  const maxIter = 200;
  const eps = 1e-14;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

/** Inverse regularized incomplete beta via bisection + Newton. */
export function betaincinv(p: number, a: number, b: number): number {
  if (!(a > 0) || !(b > 0) || !(p >= 0 && p <= 1)) return NaN;
  if (p === 0) return 0;
  if (p === 1) return 1;

  let lo = 0;
  let hi = 1;
  let x = a / (a + b);
  if (!(x > 0 && x < 1)) x = 0.5;

  for (let i = 0; i < 60; i++) {
    const f = betainc(x, a, b) - p;
    if (Math.abs(f) < 1e-12) break;
    const dens = Math.exp(
      (a - 1) * Math.log(x) + (b - 1) * Math.log(1 - x) - (gammaln(a) + gammaln(b) - gammaln(a + b))
    );
    if (dens > 0 && Number.isFinite(dens)) {
      const step = f / dens;
      const nx = x - step;
      if (nx > lo && nx < hi) {
        x = nx;
      } else {
        if (f > 0) hi = x;
        else lo = x;
        x = 0.5 * (lo + hi);
      }
    } else {
      if (f > 0) hi = x;
      else lo = x;
      x = 0.5 * (lo + hi);
    }
  }
  return Math.min(1, Math.max(0, x));
}
