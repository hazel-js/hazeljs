import { array, NDArray, RandomGenerator } from '@hazeljs/numeric';
import { readFileSync } from 'fs';
import { join } from 'path';
import { mean, NumericalError, regression, stats, tests, ValidationError } from './index';
import type { GlmFamily, MannWhitneyOptions } from './index';

type FitReference = {
  features: number[][];
  response: number[];
  intercept: boolean;
  coefficients: number[];
  standardErrors: number[];
  pValues: number[];
  fittedValues: number[];
};

const fixture = JSON.parse(
  readFileSync(join(__dirname, '__fixtures__/phase_two_reference.json'), 'utf8')
) as {
  ols: (FitReference & { residualVariance: number; rSquared: number; adjustedRSquared: number })[];
  glm: Record<'binomial' | 'poisson', FitReference & { deviance: number }>;
  anova: { groups: number[][]; statistic: number; pValue: number };
  mannWhitney: {
    x: number[];
    y: number[];
    cases: (MannWhitneyOptions & { statistic: number; pValue: number })[];
  };
  shapiro: { values: number[]; statistic: number; pValue: number }[];
  bootstrap: Record<'percentile' | 'basic', { low: number; high: number; standardError: number }>;
};

function expectVector(actual: Float64Array, expected: number[], digits = 9): void {
  expect(actual).toHaveLength(expected.length);
  for (let i = 0; i < actual.length; i++) expect(actual[i]).toBeCloseTo(expected[i], digits);
}

describe('Phase 2 regression', () => {
  test.each(fixture.ols)('OLS matches statsmodels with intercept=$intercept', (reference) => {
    const fit = regression.ols(array(reference.features), reference.response, {
      intercept: reference.intercept,
    });
    expectVector(fit.coefficients, reference.coefficients);
    expectVector(fit.standardErrors, reference.standardErrors);
    expectVector(fit.pValues, reference.pValues);
    expectVector(fit.fittedValues, reference.fittedValues);
    expect(fit.degreesOfFreedom).toBe(reference.response.length - reference.coefficients.length);
    expect(fit.residualVariance).toBeCloseTo(reference.residualVariance, 9);
    expect(fit.rSquared).toBeCloseTo(reference.rSquared, 9);
    expect(fit.adjustedRSquared).toBeCloseTo(reference.adjustedRSquared, 9);
  });

  test.each(['binomial', 'poisson'] as const)('%s GLM matches statsmodels', (family) => {
    const reference = fixture.glm[family];
    const fit = regression.glm(reference.features, reference.response, { family });
    expectVector(fit.coefficients, reference.coefficients, 6);
    expectVector(fit.standardErrors, reference.standardErrors, 6);
    expectVector(fit.pValues, reference.pValues, 6);
    expectVector(fit.fittedValues, reference.fittedValues, 6);
    expect(fit.deviance).toBeCloseTo(reference.deviance, 8);
  });

  test('Gaussian GLM uses the same fit and inference as OLS', () => {
    const { features, response } = fixture.ols[0];
    const ols = regression.ols(features, response);
    const glm = regression.glm(features, response, { family: 'gaussian' });
    expect(glm.coefficients).toEqual(ols.coefficients);
    expect(glm.pValues).toEqual(ols.pValues);
    expect(glm.deviance).toBeCloseTo(ols.residualVariance * ols.degreesOfFreedom);
  });

  test('omission removes complete design rows and leaves the supplied inputs intact', () => {
    const x = [[1], [NaN], [3], [4], [5]];
    const y = Float32Array.of(1, 2, 4, NaN, 9);
    const fit = regression.ols(x, y, { nanPolicy: 'omit' });
    expect(fit.sampleSize).toBe(3);
    expect(fit.omitted).toBe(2);
    expect(fit.coefficients).toEqual(regression.ols([[1], [3], [5]], [1, 4, 9]).coefficients);
    expect(x[1][0]).toBeNaN();
    expect(y[3]).toBeNaN();
    expect(() => regression.ols(x, y)).toThrow(ValidationError);
  });

  test('QR handles columns with different scales and rejects deficient designs', () => {
    const fit = regression.ols([[1e-12], [2e-12], [3e-12], [4e-12]], [2, 4, 5, 9]);
    expect(fit.coefficients[1] * 1e-12).toBeCloseTo(2.2, 10);
    expect(() => regression.ols([[1], [1], [1]], [2, 3, 4])).toThrow(/rank deficient/);
    expect(() => regression.ols([[1], [2, 3], [4]], [2, 3, 4])).toThrow(ValidationError);
  });

  test('GLM rejects invalid responses and fails explicitly when a finite fit cannot be found', () => {
    const { features, response } = fixture.glm.poisson;
    expect(() => regression.glm(features, response, { family: 'binomial' })).toThrow(
      ValidationError
    );
    expect(() =>
      regression.glm(features, response, { family: 'poisson', maxIterations: 1 })
    ).toThrow(NumericalError);
    expect(() =>
      regression.glm([[-2], [-1], [1], [2]], [0, 0, 1, 1], { family: 'binomial' })
    ).toThrow(NumericalError);
  });

  test.each([
    ['poisson', 0],
    ['binomial', 1],
  ] as [GlmFamily, number][])(
    '%s without an intercept can fit a constant response',
    (family, value) => {
      const fit = regression.glm([[-2], [-1], [1], [2]], [value, value, value, value], {
        family,
        intercept: false,
      });
      expect(fit.coefficients[0]).toBeCloseTo(0, 9);
    }
  );
});

describe('Phase 2 inference', () => {
  test('one-way ANOVA matches SciPy for unequal size groups', () => {
    const fit = tests.anovaOneWay(fixture.anova.groups);
    expect(fit.statistic).toBeCloseTo(fixture.anova.statistic, 10);
    expect(fit.pValue).toBeCloseTo(fixture.anova.pValue, 10);
    expect(fit.metadata).toEqual({ dfBetween: 2, dfWithin: 9, groupSizes: [4, 3, 5] });
    expect(fit.effectSize?.value).toBeCloseTo((2 * fit.statistic) / (2 * fit.statistic + 9));
  });

  test('ANOVA distinguishes undefined and infinite statistics for constant groups', () => {
    expect(
      tests.anovaOneWay([
        [1, 1],
        [1, 1],
      ]).pValue
    ).toBeNaN();
    const fit = tests.anovaOneWay([
      [0, 0],
      [1, 1, 1, 1, 1, 1, 1],
      [10, 10],
    ]);
    expect(fit.statistic).toBe(Infinity);
    expect(fit.pValue).toBe(0);
  });

  test('ANOVA preserves a very small upper-tail probability', () => {
    const fit = tests.anovaOneWay([
      [0, 1, 2, 3, 4],
      [10000, 10001, 10002, 10003, 10004],
    ]);
    expect(fit.pValue).toBeGreaterThan(0);
    expect(fit.pValue).toBeLessThan(1e-26);
  });

  test.each(fixture.mannWhitney.cases)(
    'Mann–Whitney matches SciPy ($alternative, continuity=$continuity)',
    (reference) => {
      const { x, y } = fixture.mannWhitney;
      const fit = tests.mannWhitneyU(x, y, reference);
      expect(fit.statistic).toBe(reference.statistic);
      expect(fit.pValue).toBeCloseTo(reference.pValue, 10);
    }
  );

  test.each(fixture.shapiro)('Shapiro–Wilk matches SciPy ($statistic)', (reference) => {
    const fit = tests.shapiroWilk(reference.values);
    expect(fit.statistic).toBeCloseTo(reference.statistic, 6);
    expect(fit.pValue).toBeCloseTo(reference.pValue, 5);
  });

  test('inference obeys the selected nonfinite-value policy', () => {
    expect(tests.shapiroWilk([1, 2, 3, NaN]).statistic).toBeCloseTo(1);
    expect(tests.mannWhitneyU([NaN], [1], { nanPolicy: 'propagate' }).pValue).toBeNaN();
    const result = tests.anovaOneWay(
      [
        [1, Infinity],
        [2, 3],
      ],
      { nanPolicy: 'propagate' }
    );
    expect(result.pValue).toBeNaN();
    expect(result.rejectNull).toBe(false);
    expect(() => tests.shapiroWilk([1, 2, 3, NaN], { nanPolicy: 'raise' })).toThrow(
      ValidationError
    );
  });
});

describe('bootstrap', () => {
  class ExhaustivePairGenerator extends RandomGenerator {
    private draw = 0;
    override integers(): NDArray {
      const index = this.draw++;
      return array([Math.floor(index / 2), index % 2]);
    }
  }

  test.each(['percentile', 'basic'] as const)(
    '%s intervals match SciPy on the same draws',
    (method) => {
      const result = stats.bootstrap([2, 6], (sample) => mean(sample) ** 2, {
        method,
        level: 0.5,
        nResamples: 4,
        rng: new ExhaustivePairGenerator(),
      });
      expect(result.estimate).toBe(16);
      expect(result.distribution).toEqual(Float64Array.of(4, 16, 16, 36));
      expect(result.confidenceInterval).toEqual({
        low: fixture.bootstrap[method].low,
        high: fixture.bootstrap[method].high,
        level: 0.5,
      });
      expect(result.standardError).toBeCloseTo(fixture.bootstrap[method].standardError, 10);
    }
  );

  test('seeded resamples are reproducible and callback mutations cannot change the input', () => {
    const input = Float64Array.of(4, 1, 7, 2);
    const options = { seed: 42, nResamples: 30 };
    const statistic = (sample: Float64Array): number => mean(sample.sort());
    expect(stats.bootstrap(input, statistic, options)).toEqual(
      stats.bootstrap(input, statistic, options)
    );
    expect(input).toEqual(Float64Array.of(4, 1, 7, 2));
  });

  test('nonfinite input and nonfinite statistic output are handled separately', () => {
    const result = stats.bootstrap([NaN, 2], mean, { nResamples: 2, nanPolicy: 'propagate' });
    expect(result.estimate).toBeNaN();
    expect(result.distribution).toEqual(Float64Array.of(NaN, NaN));
    expect(() => stats.bootstrap([1, 2], () => Infinity)).toThrow(NumericalError);
  });
});
