import type { RandomGenerator } from '@hazeljs/numeric';

export type SampleOptions = {
  size?: number;
  seed?: number;
  rng?: RandomGenerator;
};

export type ContinuousDistribution = {
  pdf(x: number, ...params: number[]): number;
  logPdf(x: number, ...params: number[]): number;
  cdf(x: number, ...params: number[]): number;
  sf(x: number, ...params: number[]): number;
  ppf(p: number, ...params: number[]): number;
  mean(...params: number[]): number;
  variance(...params: number[]): number;
  sample: (...args: Array<number | SampleOptions | undefined>) => Float64Array;
};

export type DiscreteDistribution = {
  pmf(k: number, ...params: number[]): number;
  logPmf(k: number, ...params: number[]): number;
  cdf(k: number, ...params: number[]): number;
  sf(k: number, ...params: number[]): number;
  ppf(p: number, ...params: number[]): number;
  mean(...params: number[]): number;
  variance(...params: number[]): number;
  sample: (...args: Array<number | SampleOptions | undefined>) => Float64Array;
};
