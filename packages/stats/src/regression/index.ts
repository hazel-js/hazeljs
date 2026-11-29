import { glm } from './glm';
import { ols } from './ols';

export { glm, ols };
export type { DesignInput, RegressionOptions } from './design';
export type { GlmFamily, GlmOptions, GlmResult } from './glm';
export type { OlsResult, RegressionResult } from './ols';

export const regression = { ols, glm };
