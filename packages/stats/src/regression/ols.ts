import type { ArrayInput } from '../core/types';
import { mean } from '../descriptive';
import { studentt } from '../distributions/studentt';
import { NumericalError } from '../errors';
import { leastSquares, predictLinear, prepareDesign } from './design';
import type { DesignInput, RegressionOptions } from './design';

export type RegressionResult = {
  coefficients: Float64Array;
  standardErrors: Float64Array;
  pValues: Float64Array;
  fittedValues: Float64Array;
  residuals: Float64Array;
  sampleSize: number;
  omitted: number;
  degreesOfFreedom: number;
};

export type OlsResult = RegressionResult & {
  residualVariance: number;
  rSquared: number;
  adjustedRSquared: number;
};

export function ols(
  input: DesignInput,
  response: ArrayInput,
  opts: RegressionOptions = {}
): OlsResult {
  const { x, y, omitted, intercept } = prepareDesign(input, response, opts);
  const fit = leastSquares(x, y);
  const { coefficients } = fit;
  const fittedValues = predictLinear(x, coefficients);
  const residuals = y.map((value, i) => value - fittedValues[i]);
  const sampleSize = y.length;
  const degreesOfFreedom = sampleSize - coefficients.length;
  const residualVariance =
    residuals.reduce((sum, residual) => sum + residual ** 2, 0) / degreesOfFreedom;
  const center = intercept ? mean(y) : 0;
  const totalSumSquares = y.reduce((sum, value) => sum + (value - center) ** 2, 0);
  if (!Number.isFinite(residualVariance) || !Number.isFinite(totalSumSquares)) {
    throw new NumericalError('OLS sums of squares overflowed');
  }
  const errorRatio = (residualVariance / totalSumSquares) * degreesOfFreedom;
  const rSquared = totalSumSquares === 0 ? NaN : 1 - errorRatio;
  const standardErrors = fit.standardErrors(Math.sqrt(residualVariance));
  const pValues = coefficients.map(
    (coefficient, j) =>
      2 * studentt.cdf(-Math.abs(coefficient / standardErrors[j]), degreesOfFreedom)
  );
  return {
    coefficients,
    standardErrors,
    pValues,
    fittedValues,
    residuals,
    sampleSize,
    omitted,
    degreesOfFreedom,
    residualVariance,
    rSquared,
    adjustedRSquared: 1 - ((1 - rSquared) * (sampleSize - Number(intercept))) / degreesOfFreedom,
  };
}
