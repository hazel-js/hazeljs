/** Error function via Abramowitz & Stegun 7.1.26 approximation (max error ~1.5e-7). */
export function erf(x: number): number {
  if (!Number.isFinite(x)) {
    if (x === Infinity) return 1;
    if (x === -Infinity) return -1;
    return NaN;
  }
  if (x === 0) return 0;
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const y = 1 - ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-ax * ax);
  return sign * y;
}

export function erfc(x: number): number {
  return 1 - erf(x);
}

/** Inverse complementary error function (Winitzki-style / rational approximation). */
export function erfcinv(y: number): number {
  if (!(y >= 0 && y <= 2)) return NaN;
  if (y === 0) return Infinity;
  if (y === 2) return -Infinity;
  if (y === 1) return 0;

  const sign = y < 1 ? 1 : -1;
  const q = y < 1 ? y : 2 - y;
  // Initial approximation
  const t = Math.sqrt(-2 * Math.log(q / 2));
  let x = -0.70711 * ((2.30753 + t * 0.27061) / (1 + t * (0.99229 + t * 0.04481)) - t);

  // Halley refinement using erf
  for (let i = 0; i < 3; i++) {
    const err = erfc(x) - q;
    const d = (-2 / Math.sqrt(Math.PI)) * Math.exp(-x * x);
    x -= err / (d - (x * err) / 1);
  }
  return sign * x;
}

export function erfinv(x: number): number {
  return erfcinv(1 - x);
}
