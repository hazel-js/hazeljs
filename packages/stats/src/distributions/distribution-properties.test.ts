import { beta, binomial, chi2, exponential, f, gamma, poisson, studentt } from './index';

describe('continuous distribution contracts', () => {
  test('Gamma and chi-square agree for shape 2 and scale 2', () => {
    const x = 2;
    const density = 1 / (2 * Math.E);
    const probability = 1 - 2 / Math.E;
    expect(gamma.pdf(x, 2, 2)).toBeCloseTo(density);
    expect(gamma.logPdf(x, 2, 2)).toBeCloseTo(Math.log(density));
    expect(gamma.cdf(x, 2, 2)).toBeCloseTo(probability);
    expect(gamma.sf(x, 2, 2)).toBeCloseTo(1 - probability);
    expect(gamma.ppf(probability, 2, 2)).toBeCloseTo(x);
    expect(gamma.variance(2, 2)).toBe(8);
    expect(gamma.cdf(0, 2)).toBe(0);
    expect(gamma.logPdf(-1, 2)).toBe(-Infinity);
    expect(gamma.ppf(0, 2)).toBe(0);
    expect(gamma.ppf(1, 2)).toBe(Infinity);
    expect(gamma.ppf(-1, 2)).toBeNaN();
    expect(() => gamma.mean(2, 0)).toThrow('shape and scale');

    expect(chi2.pdf(x, 4)).toBeCloseTo(density);
    expect(chi2.logPdf(x, 4)).toBeCloseTo(Math.log(density));
    expect(chi2.sf(x, 4)).toBeCloseTo(1 - probability);
    expect(chi2.ppf(probability, 4)).toBeCloseTo(x);
    expect(chi2.variance(4)).toBe(8);
    expect(chi2.pdf(0, 1)).toBe(Infinity);
    expect(chi2.logPdf(-1, 4)).toBe(-Infinity);
    expect(chi2.ppf(0, 4)).toBe(0);
    expect(chi2.ppf(1, 4)).toBe(Infinity);
    expect(chi2.ppf(2, 4)).toBeNaN();
    expect(() => chi2.mean(0)).toThrow('df');
  });

  test('Exponential handles scale, support, and half life', () => {
    const scale = 3;
    const halfLife = scale * Math.log(2);
    expect(exponential.pdf(halfLife, scale)).toBeCloseTo(1 / 6);
    expect(exponential.logPdf(halfLife, scale)).toBeCloseTo(Math.log(1 / 6));
    expect(exponential.cdf(halfLife, scale)).toBeCloseTo(0.5);
    expect(exponential.sf(halfLife, scale)).toBeCloseTo(0.5);
    expect(exponential.ppf(0.5, scale)).toBeCloseTo(halfLife);
    expect(exponential.variance(scale)).toBe(9);
    expect(exponential.pdf(-1, scale)).toBe(0);
  });

  test('Beta has finite support and a symmetric density for equal shapes', () => {
    expect(beta.pdf(0.5, 2, 2)).toBeCloseTo(1.5);
    expect(beta.logPdf(0.5, 2, 2)).toBeCloseTo(Math.log(1.5));
    expect(beta.cdf(0.5, 2, 2)).toBeCloseTo(0.5);
    expect(beta.sf(0.5, 2, 2)).toBeCloseTo(0.5);
    expect(beta.ppf(0.5, 2, 2)).toBeCloseTo(0.5);
    expect(beta.variance(2, 2)).toBeCloseTo(1 / 20);
    expect(beta.cdf(0, 2, 2)).toBe(0);
    expect(beta.cdf(1, 2, 2)).toBe(1);
    expect(beta.logPdf(2, 2, 2)).toBe(-Infinity);
    expect(beta.ppf(-1, 2, 2)).toBeNaN();
    expect(() => beta.mean(0, 2)).toThrow('must be > 0');
  });

  test('F distribution with two numerator degrees has a closed-form tail', () => {
    const tail = (3 / 4) ** 3;
    expect(f.pdf(1, 2, 6)).toBeCloseTo((3 / 4) ** 4);
    expect(f.logPdf(1, 2, 6)).toBeCloseTo(4 * Math.log(3 / 4));
    expect(f.cdf(1, 2, 6)).toBeCloseTo(1 - tail);
    expect(f.sf(1, 2, 6)).toBeCloseTo(tail);
    expect(f.ppf(1 - tail, 2, 6)).toBeCloseTo(1);
    expect(f.mean(2, 6)).toBe(1.5);
    expect(f.variance(2, 6)).toBeCloseTo(6.75);
    expect(f.mean(2, 2)).toBeNaN();
    expect(f.variance(2, 4)).toBeNaN();
    expect(f.logPdf(-1, 2, 6)).toBe(-Infinity);
    expect(f.sf(0, 2, 6)).toBe(1);
    expect(f.ppf(0, 2, 6)).toBe(0);
    expect(f.ppf(1, 2, 6)).toBe(Infinity);
    expect(f.ppf(2, 2, 6)).toBeNaN();
    expect(() => f.cdf(1, 2, 0)).toThrow('df');
  });

  test('Student t with one degree is Cauchy under location and scale', () => {
    expect(studentt.logPdf(4, 1, 2, 2)).toBeCloseTo(-Math.log(4 * Math.PI));
    expect(studentt.cdf(4, 1, 2, 2)).toBeCloseTo(0.75);
    expect(studentt.sf(4, 1, 2, 2)).toBeCloseTo(0.25);
    expect(studentt.ppf(0.75, 1, 2, 2)).toBeCloseTo(4);
    expect(studentt.ppf(0.5, 1, 2, 2)).toBe(2);
    expect(studentt.ppf(0, 1)).toBe(-Infinity);
    expect(studentt.ppf(1, 1)).toBe(Infinity);
    expect(studentt.ppf(2, 1)).toBeNaN();
    expect(studentt.mean(1)).toBeNaN();
    expect(studentt.mean(5, 2)).toBe(2);
    expect(studentt.variance(5, 0, 2)).toBeCloseTo(20 / 3);
    expect(studentt.variance(2)).toBeNaN();
    expect(() => studentt.pdf(1, 0)).toThrow('df');
    expect(() => studentt.ppf(0.5, 1, 0, 0)).toThrow('scale');
  });
});

describe('discrete distribution contracts', () => {
  test('binomial quantiles locate the first count reaching the requested probability', () => {
    expect(binomial.pmf(2, 4, 0.5)).toBeCloseTo(3 / 8);
    expect(binomial.logPmf(2, 4, 0.5)).toBeCloseTo(Math.log(3 / 8));
    expect(binomial.cdf(1.9, 4, 0.5)).toBeCloseTo(5 / 16);
    expect(binomial.sf(1, 4, 0.5)).toBeCloseTo(11 / 16);
    expect(binomial.ppf(0.5, 4, 0.5)).toBe(2);
    expect(binomial.mean(4, 0.5)).toBe(2);
    expect(binomial.variance(4, 0.5)).toBe(1);
    expect(binomial.cdf(-1, 4, 0.5)).toBe(0);
    expect(binomial.logPmf(1.5, 4, 0.5)).toBe(-Infinity);
    expect(binomial.pmf(0, 4, 0)).toBe(1);
    expect(binomial.pmf(4, 4, 1)).toBe(1);
    expect(binomial.ppf(0, 4, 0.5)).toBe(0);
    expect(binomial.ppf(1, 4, 0.5)).toBe(4);
    expect(binomial.ppf(2, 4, 0.5)).toBeNaN();
    expect(() => binomial.mean(-1, 0.5)).toThrow('non-negative integer');
    expect(() => binomial.mean(4, 2)).toThrow('p must be');
  });

  test('Poisson exposes count probabilities and a degenerate zero rate', () => {
    expect(poisson.pmf(2, 2)).toBeCloseTo(2 * Math.exp(-2));
    expect(poisson.logPmf(2, 2)).toBeCloseTo(Math.log(2) - 2);
    expect(poisson.cdf(1, 2)).toBeCloseTo(3 * Math.exp(-2));
    expect(poisson.sf(1, 2)).toBeCloseTo(1 - 3 * Math.exp(-2));
    expect(poisson.ppf(0.5, 2)).toBe(2);
    expect(poisson.variance(2)).toBe(2);
    expect(poisson.pmf(0, 0)).toBe(1);
    expect(poisson.pmf(1, 0)).toBe(0);
    expect(poisson.logPmf(-1, 2)).toBe(-Infinity);
    expect(poisson.ppf(0, 2)).toBe(0);
    expect(poisson.ppf(1, 2)).toBe(Infinity);
    expect(poisson.ppf(-1, 2)).toBeNaN();
    expect(() => poisson.mean(-1)).toThrow('mu must be >= 0');
  });
});

const samples = { size: 6, seed: 42 };
const samplers = [
  { name: 'gamma', draw: () => gamma.sample(2, 3, samples), accepts: (x: number) => x > 0 },
  { name: 'exponential', draw: () => exponential.sample(samples), accepts: (x: number) => x > 0 },
  { name: 'chi-square', draw: () => chi2.sample(4, samples), accepts: (x: number) => x > 0 },
  { name: 'beta', draw: () => beta.sample(2, 3, samples), accepts: (x: number) => x > 0 && x < 1 },
  { name: 'F', draw: () => f.sample(2, 6, samples), accepts: (x: number) => x > 0 },
  { name: 'Student t', draw: () => studentt.sample(4, 0, 1, samples), accepts: Number.isFinite },
  {
    name: 'binomial',
    draw: () => binomial.sample(4, 0.5, samples),
    accepts: (x: number) => Number.isInteger(x) && x >= 0 && x <= 4,
  },
  {
    name: 'Poisson',
    draw: () => poisson.sample(2, samples),
    accepts: (x: number) => Number.isInteger(x) && x >= 0,
  },
];

test.each(samplers)(
  '$name samples are reproducible and lie in the support',
  ({ draw, accepts }) => {
    const output = draw();
    expect(output).toBeInstanceOf(Float64Array);
    expect(output).toHaveLength(samples.size);
    expect(output).toEqual(draw());
    expect(output.every((x) => Number.isFinite(x) && accepts(x))).toBe(true);
  }
);
