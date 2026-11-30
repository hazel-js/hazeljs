export { ttestOneSample, ttestIndependent, ttestPaired } from './ttest';
export type { TTestOptions } from './ttest';
export { proportionOne, proportionTwo } from './proportion';
export type { ProportionOptions } from './proportion';
export { chiSquareIndependence, chiSquareGoodnessOfFit } from './chisquare';
export type { ChiSquareOptions } from './chisquare';
export { anovaOneWay } from './anova';
export { mannWhitneyU } from './mann-whitney';
export type { MannWhitneyOptions } from './mann-whitney';
export { shapiroWilk } from './shapiro-wilk';
export type { InferenceOptions } from './phase-two-options';

import { ttestOneSample, ttestIndependent, ttestPaired } from './ttest';
import { proportionOne, proportionTwo } from './proportion';
import { chiSquareIndependence, chiSquareGoodnessOfFit } from './chisquare';
import { anovaOneWay } from './anova';
import { mannWhitneyU } from './mann-whitney';
import { shapiroWilk } from './shapiro-wilk';

export const tests = {
  ttestOneSample,
  ttestIndependent,
  ttestPaired,
  proportionOne,
  proportionTwo,
  chiSquareIndependence,
  chiSquareGoodnessOfFit,
  anovaOneWay,
  mannWhitneyU,
  shapiroWilk,
};
