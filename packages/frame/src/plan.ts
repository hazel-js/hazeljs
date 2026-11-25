/**
 * Immutable, versioned query plan.
 * Live connections and file paths stay outside the serialized plan.
 */

import type { ColumnKind, SchemaMap } from './schema';
import { FrameQueryError } from './schema';

export const PLAN_VERSION = 1 as const;

export type CompareOp = 'eq' | 'neq' | 'lt' | 'lte' | 'gt' | 'gte';
export type NullCheckOp = 'isNull' | 'isNotNull';
export type FilterOp = CompareOp | NullCheckOp;
export type SortDirection = 'asc' | 'desc';

export type TypedLiteral =
  | { kind: 'string'; value: string }
  | { kind: 'number'; value: number }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'bigint'; value: string } // decimal-string encoding
  | { kind: 'timestamp'; value: string }; // ISO-8601 UTC

export type AggregateExpr = { fn: 'sum'; column: string } | { fn: 'count'; column?: string };

export type PlanOp =
  | { type: 'select'; columns: string[] }
  | { type: 'filter'; column: string; op: FilterOp; literal?: TypedLiteral }
  | { type: 'groupBy'; columns: string[] }
  | { type: 'aggregate'; aggregations: Record<string, AggregateExpr> }
  | { type: 'sort'; sorts: Array<{ column: string; direction: SortDirection }> }
  | { type: 'limit'; count: number };

export type QueryPlan = {
  version: typeof PLAN_VERSION;
  schema: SchemaMap;
  ops: PlanOp[];
};

export type SourceBinding =
  | { type: 'records'; rows: Record<string, unknown>[]; schema: SchemaMap }
  | { type: 'csv'; path: string; schema: SchemaMap }
  | { type: 'parquet'; path: string; schema: SchemaMap };

export function literalFromValue(
  value: string | number | boolean | bigint | Date,
  columnKind: ColumnKind
): TypedLiteral {
  switch (columnKind) {
    case 'string':
      if (typeof value !== 'string') {
        throw new FrameQueryError(`Expected string literal for ${columnKind} column.`);
      }
      return { kind: 'string', value };
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new FrameQueryError(`Expected finite number literal.`);
      }
      return { kind: 'number', value };
    case 'boolean':
      if (typeof value !== 'boolean') {
        throw new FrameQueryError(`Expected boolean literal.`);
      }
      return { kind: 'boolean', value };
    case 'bigint':
      if (typeof value === 'bigint') {
        return { kind: 'bigint', value: value.toString(10) };
      }
      if (typeof value === 'number' && Number.isInteger(value)) {
        return { kind: 'bigint', value: BigInt(value).toString(10) };
      }
      throw new FrameQueryError(`Expected bigint literal.`);
    case 'timestamp':
      if (value instanceof Date) {
        return { kind: 'timestamp', value: value.toISOString() };
      }
      if (typeof value === 'string') {
        const d = new Date(value);
        if (Number.isNaN(d.getTime())) {
          throw new FrameQueryError(`Invalid timestamp literal: ${value}`);
        }
        return { kind: 'timestamp', value: d.toISOString() };
      }
      throw new FrameQueryError(`Expected timestamp literal.`);
    default: {
      const _exhaustive: never = columnKind;
      return _exhaustive;
    }
  }
}

export function materializeLiteral(lit: TypedLiteral): string | number | boolean | bigint | Date {
  switch (lit.kind) {
    case 'string':
      return lit.value;
    case 'number':
      return lit.value;
    case 'boolean':
      return lit.value;
    case 'bigint':
      return BigInt(lit.value);
    case 'timestamp':
      return new Date(lit.value);
    default: {
      const _exhaustive: never = lit;
      return _exhaustive;
    }
  }
}

export function clonePlan(plan: QueryPlan): QueryPlan {
  return {
    version: plan.version,
    schema: { ...plan.schema },
    ops: plan.ops.map((op) => structuredClone(op)),
  };
}

export function appendOp(plan: QueryPlan, op: PlanOp): QueryPlan {
  return {
    version: plan.version,
    schema: { ...plan.schema },
    ops: [...plan.ops, op],
  };
}

/** Project schema after applying ops (for result typing / agent response). */
export function resultSchemaOf(plan: QueryPlan): SchemaMap {
  let schema: SchemaMap = { ...plan.schema };
  let groupKeys: string[] | null = null;

  for (const op of plan.ops) {
    switch (op.type) {
      case 'select': {
        const next: SchemaMap = {};
        for (const c of op.columns) {
          if (!(c in schema)) {
            throw new FrameQueryError(`Unknown column "${c}" in select.`);
          }
          next[c] = schema[c];
        }
        schema = next;
        break;
      }
      case 'groupBy':
        groupKeys = [...op.columns];
        break;
      case 'aggregate': {
        const next: SchemaMap = {};
        const keys = groupKeys ?? [];
        for (const k of keys) {
          if (!(k in schema)) {
            throw new FrameQueryError(`Unknown group key "${k}".`);
          }
          next[k] = schema[k];
        }
        for (const [alias, expr] of Object.entries(op.aggregations)) {
          if (expr.fn === 'count') {
            next[alias] = 'bigint';
          } else if (expr.fn === 'sum') {
            const colKind = schema[expr.column];
            if (colKind !== 'number' && colKind !== 'bigint') {
              throw new FrameQueryError(
                `sum() requires a numeric column; "${expr.column}" is ${colKind}.`
              );
            }
            next[alias] = colKind;
          }
        }
        schema = next;
        groupKeys = null;
        break;
      }
      default:
        break;
    }
  }
  return schema;
}
