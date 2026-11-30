import type { AggregateExpr } from './plan';
import type { ColumnKind, NumericKinds, SchemaMap } from './schema';

/** sum() — runtime validates numeric columns; prefer calling through .aggregate(). */
export function sum<C extends string>(column: C): { fn: 'sum'; column: C } {
  return { fn: 'sum', column };
}

/** count() — counts rows even when a measure is null. */
export function count(column?: string): Extract<AggregateExpr, { fn: 'count' }> {
  return column === undefined ? { fn: 'count' } : { fn: 'count', column };
}

export type NumericColumnNames<S extends SchemaMap> = {
  [K in keyof S]-?: S[K] extends NumericKinds ? K : never;
}[keyof S] &
  string;

export type AggregateResultSchema<
  GroupKeys extends string,
  Aggs extends Record<string, AggregateExpr>,
  Base extends SchemaMap,
> = {
  [K in GroupKeys]: Base[K];
} & {
  [A in keyof Aggs]: Aggs[A] extends { fn: 'count' }
    ? 'bigint'
    : Aggs[A] extends { fn: 'sum'; column: infer C }
      ? C extends keyof Base
        ? Base[C] extends NumericKinds
          ? Base[C]
          : never
        : never
      : never;
};

export function resultKindForAggregate(expr: AggregateExpr, schema: SchemaMap): ColumnKind {
  if (expr.fn === 'count') return 'bigint';
  return schema[expr.column];
}
