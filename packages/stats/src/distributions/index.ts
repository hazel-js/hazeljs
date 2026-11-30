export type { SampleOptions, ContinuousDistribution, DiscreteDistribution } from './types';
export { normal } from './normal';
export { studentt } from './studentt';
export { chi2 } from './chi2';
export { f } from './f';
export { gamma, exponential } from './gamma';
export { beta } from './beta';
export { binomial } from './binomial';
export { poisson } from './poisson';

import { normal } from './normal';
import { studentt } from './studentt';
import { chi2 } from './chi2';
import { f } from './f';
import { gamma, exponential } from './gamma';
import { beta } from './beta';
import { binomial } from './binomial';
import { poisson } from './poisson';

export const distributions = {
  normal,
  studentt,
  chi2,
  f,
  gamma,
  exponential,
  beta,
  binomial,
  poisson,
};
