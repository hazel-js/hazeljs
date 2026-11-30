import type { ArrayInput } from '../core/types';
import { normal } from '../distributions/normal';
import { NumericalError, ValidationError } from '../errors';
import { leastSquares, predictLinear, prepareDesign } from './design';
import type { DesignInput, RegressionOptions } from './design';
import { ols } from './ols';
import type { RegressionResult } from './ols';

export type GlmFamily = 'gaussian' | 'binomial' | 'poisson';
export type GlmOptions = RegressionOptions & {
  family: GlmFamily;
  maxIterations?: number;
  tolerance?: number;
};
export type GlmResult = RegressionResult & {
  family: GlmFamily;
  link: 'identity' | 'logit' | 'log';
  deviance: number;
  iterations: number;
};

/** Fit an unweighted GLM using its canonical link. */
export function glm(input: DesignInput, response: ArrayInput, opts: GlmOptions): GlmResult {
  const { family, maxIterations = 100, tolerance = 1e-8 } = opts;
  if (!Number.isSafeInteger(maxIterations) || maxIterations < 1) {
    throw new ValidationError('maxIterations must be a positive integer');
  }
  if (!(tolerance > 0 && tolerance < 1)) {
    throw new ValidationError('tolerance must be between 0 and 1');
  }
  if (family === 'gaussian') {
    const { residualVariance, degreesOfFreedom, ...fit } = ols(input, response, opts);
    return {
      ...fit,
      degreesOfFreedom,
      family,
      link: 'identity',
      deviance: residualVariance * degreesOfFreedom,
      iterations: 1,
    };
  }
  if (family !== 'binomial' && family !== 'poisson') {
    throw new ValidationError('Unknown GLM family');
  }
  const { x, y, omitted, intercept } = prepareDesign(input, response, opts);
  const binomial = family === 'binomial';
  if (binomial && y.some((value) => value !== 0 && value !== 1)) {
    throw new ValidationError('Binomial GLM requires binary responses');
  }
  if (!binomial && y.some((value) => !Number.isSafeInteger(value) || value < 0)) {
    throw new ValidationError('Poisson GLM requires nonnegative integer counts');
  }
  if (
    intercept &&
    (y.every((value) => value === 0) || (binomial && y.every((value) => value === 1)))
  ) {
    throw new NumericalError('The GLM response is on the boundary of the parameter space');
  }

  let coefficients = new Float64Array(x[0].length);
  let state = evaluate(new Float64Array(y.length), y, binomial);
  for (let iterations = 1; iterations <= maxIterations; iterations++) {
    const increment = leastSquares(x, state.workingResidual, state.rootWeights).coefficients;
    const predictorStep = predictLinear(x, increment);
    const maxStep = predictorStep.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
    if (!Number.isFinite(maxStep)) break;
    let step = maxStep > 10 ? 10 / maxStep : 1;
    let candidate = coefficients.map((value, j) => value + step * increment[j]);
    let next = evaluate(predictLinear(x, candidate), y, binomial);
    // Near convergence, rounding in the deviance sum can outweigh the improvement.
    const maxDeviance = state.deviance + 8 * Number.EPSILON * Math.max(1, state.deviance);
    // Step halving guards against overshooting the likelihood maximum.
    for (
      let attempt = 0;
      attempt < 24 && !(next.deviance <= maxDeviance) && maxStep > tolerance;
      attempt++
    ) {
      step /= 2;
      candidate = coefficients.map((value, j) => value + step * increment[j]);
      next = evaluate(predictLinear(x, candidate), y, binomial);
    }
    if (maxStep <= tolerance && Number.isFinite(next.deviance)) {
      const standardErrors = leastSquares(x, next.workingResidual, next.rootWeights).standardErrors(
        1
      );
      return {
        family,
        link: binomial ? 'logit' : 'log',
        coefficients: candidate,
        standardErrors,
        pValues: candidate.map((value, j) => 2 * normal.sf(Math.abs(value / standardErrors[j]))),
        fittedValues: next.fittedValues,
        residuals: y.map((value, i) => value - next.fittedValues[i]),
        sampleSize: y.length,
        omitted,
        degreesOfFreedom: y.length - coefficients.length,
        deviance: next.deviance,
        iterations,
      };
    }
    if (!(next.deviance <= maxDeviance)) break;
    coefficients = candidate;
    state = next;
  }
  throw new NumericalError('GLM did not converge to a finite fit');
}

function evaluate(
  predictor: Float64Array,
  y: Float64Array,
  binomial: boolean
): {
  fittedValues: Float64Array;
  rootWeights: Float64Array;
  workingResidual: Float64Array;
  deviance: number;
} {
  const fittedValues = new Float64Array(y.length);
  const rootWeights = new Float64Array(y.length);
  const workingResidual = new Float64Array(y.length);
  let deviance = 0;
  for (let i = 0; i < y.length; i++) {
    const eta = predictor[i];
    const value = y[i];
    if (binomial) {
      const small = Math.exp(-Math.abs(eta));
      const p = eta >= 0 ? 1 / (1 + small) : small / (1 + small);
      const q = eta >= 0 ? small / (1 + small) : 1 / (1 + small);
      fittedValues[i] = p;
      rootWeights[i] = Math.sqrt(p * q);
      workingResidual[i] = (value === 1 ? q : -p) / (p * q);
      const signedEta = value === 1 ? -eta : eta;
      deviance += 2 * (Math.max(0, signedEta) + Math.log1p(small));
    } else {
      const fitted = Math.exp(eta);
      fittedValues[i] = fitted;
      rootWeights[i] = Math.sqrt(fitted);
      workingResidual[i] = (value - fitted) / fitted;
      if (value === 0) {
        deviance += 2 * fitted;
      } else {
        const logRatio = eta - Math.log(value);
        const contribution =
          Math.abs(logRatio) < 0.5
            ? value * (Math.expm1(logRatio) - logRatio)
            : fitted - value - value * logRatio;
        deviance += 2 * contribution;
      }
    }
  }
  if (!workingResidual.every(Number.isFinite) || !rootWeights.every((weight) => weight > 0)) {
    deviance = Infinity;
  }
  return { fittedValues, rootWeights, workingResidual, deviance };
}
