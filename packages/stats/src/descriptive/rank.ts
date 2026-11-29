import { applyNanPolicy, toFloat64Array } from '../core/observations';
import type { ArrayInput, NanPolicy } from '../core/types';
import { ValidationError } from '../errors';

export type RankMethod = 'average' | 'min' | 'max' | 'dense' | 'ordinal';
export type RankOptions = { method?: RankMethod; nanPolicy?: NanPolicy };

/** One-based ranks in input order, with a configurable tie method. */
export function rankdata(input: ArrayInput, opts: RankOptions = {}): Float64Array {
  const method = opts.method ?? 'average';
  if (!['average', 'min', 'max', 'dense', 'ordinal'].includes(method)) {
    throw new ValidationError('Unknown rank method');
  }
  const data = toFloat64Array(input);
  const policy = opts.nanPolicy ?? 'propagate';
  const { values, hasNan, omitted } = applyNanPolicy(data, policy);
  if (policy === 'propagate' && hasNan) return new Float64Array(data.length).fill(NaN);
  const ranks = rankValues(values, method);
  if (omitted === 0) return ranks;
  const result = new Float64Array(data.length);
  let next = 0;
  for (let i = 0; i < data.length; i++) {
    result[i] = Number.isFinite(data[i]) ? ranks[next++] : NaN;
  }
  return result;
}

/** Rank a finite sample. Shared with Spearman correlation. */
export function rankValues(values: Float64Array, method: RankMethod = 'average'): Float64Array {
  const order = Array.from({ length: values.length }, (_, i) => i);
  order.sort((i, j) => values[i] - values[j]);
  const ranks = new Float64Array(order.length);
  let dense = 0;
  let start = 0;
  while (start < order.length) {
    let end = start + 1;
    while (end < order.length && values[order[end]] === values[order[start]]) end++;
    dense++;
    const rank =
      method === 'min'
        ? start + 1
        : method === 'max'
          ? end
          : method === 'dense'
            ? dense
            : (start + end + 1) / 2;
    for (let i = start; i < end; i++) {
      ranks[order[i]] = method === 'ordinal' ? i + 1 : rank;
    }
    start = end;
  }
  return ranks;
}
