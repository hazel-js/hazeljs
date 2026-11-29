import type { NanPolicy } from '../core/types';
import { ValidationError } from '../errors';

export type InferenceOptions = { nanPolicy?: NanPolicy; alpha?: number };

export function significanceLevel(alpha = 0.05): number {
  if (!(alpha > 0 && alpha < 1)) throw new ValidationError('alpha must be between 0 and 1');
  return alpha;
}
