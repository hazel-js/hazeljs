/**
 * Log-gamma via Lanczos approximation (g=7).
 * Accurate for positive reals; uses reflection for x < 0.5.
 */
const LANCZOS_G = 7;
const LANCZOS_P = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843696540787426e-6,
  1.5056327351493116e-7,
];

export function gammaln(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  if (x < 0.5) {
    // Reflection: Γ(z)Γ(1-z) = π / sin(πz)
    return Math.log(Math.PI) - Math.log(Math.abs(Math.sin(Math.PI * x))) - gammaln(1 - x);
  }
  x -= 1;
  let a = LANCZOS_P[0]!;
  for (let i = 1; i < LANCZOS_P.length; i++) {
    a += LANCZOS_P[i]! / (x + i);
  }
  const t = x + LANCZOS_G + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

export function gamma(x: number): number {
  if (x === 0 || (x < 0 && Number.isInteger(x))) return NaN;
  return Math.exp(gammaln(x));
}

/** Digamma (derivative of log-gamma) — recurrence + asymptotic for large x. */
export function digamma(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  let result = 0;
  while (x < 8) {
    result -= 1 / x;
    x += 1;
  }
  const inv = 1 / x;
  const inv2 = inv * inv;
  result +=
    Math.log(x) -
    0.5 * inv -
    inv2 * (1 / 12 - inv2 * (1 / 120 - inv2 * (1 / 252 - inv2 * (1 / 240 - inv2 / 132))));
  return result;
}
