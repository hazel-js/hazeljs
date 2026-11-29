declare module 'jstat' {
  export const jStat: {
    mean(values: number[]): number;
    variance(values: number[], sample?: boolean): number;
    studentt: { cdf(value: number, degreesOfFreedom: number): number };
    anovafscore(groups: number[][]): number;
    centralF: { cdf(value: number, numeratorDf: number, denominatorDf: number): number };
  };
}
