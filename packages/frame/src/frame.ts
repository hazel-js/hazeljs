/**
 * Fluent typed DataFrame API.
 * Query construction is synchronous; execution is asynchronous.
 */

import { count, sum } from './aggregates';
import type { NumericColumnSummary } from './compile/numeric-summary';
import {
  executePlan,
  explainPlan,
  summarizeNumericColumn,
  type ExecuteOptions,
} from './engine/duckdb-engine';
import {
  PLAN_VERSION,
  assertSliceCount,
  clonePlan,
  literalFromValue,
  resultSchemaOf,
  type CompareOp,
  type FilterOp,
  type NullCheckOp,
  type QueryPlan,
  type SortDirection,
  type SourceBinding,
} from './plan';
import type {
  ColumnKind,
  FrameSchema,
  FrameValue,
  NumberColumnNames,
  NumericKinds,
  RowOf,
  SchemaMap,
} from './schema';
import { FrameQueryError, FrameSchemaError, inferSchemaFromRows, schemaFromDefs } from './schema';
import { planToJson, serializePlan } from './serialize/plan-codec';

export { sum, count };

type AnyRow = Record<string, FrameValue>;

export class FrameQuery<S extends SchemaMap = SchemaMap> {
  private constructor(
    private readonly plan: QueryPlan,
    private readonly source: SourceBinding
  ) {}

  static fromPlanAndSource(plan: QueryPlan, source: SourceBinding): FrameQuery {
    return new FrameQuery(plan, source);
  }

  /** Branch-safe: each builder returns a new immutable query. */
  private withOp(op: QueryPlan['ops'][number], nextSchema?: SchemaMap): FrameQuery<S> {
    const nextPlan: QueryPlan = {
      version: this.plan.version,
      schema: nextSchema ? { ...nextSchema } : { ...this.plan.schema },
      ops: [...this.plan.ops, op],
    };
    // Keep original source schema for compilation of early ops —
    // plan.schema in QueryPlan is the *source* schema; result projection is derived.
    // We store source schema separately via SourceBinding; plan.schema is source schema.
    return new FrameQuery(
      {
        version: PLAN_VERSION,
        schema: { ...this.sourceSchema() },
        ops: nextPlan.ops,
      },
      this.source
    ) as FrameQuery<S>;
  }

  private sourceSchema(): SchemaMap {
    return this.source.schema;
  }

  select<K extends keyof S & string>(...columns: K[]): FrameQuery<Pick<S, K>> {
    for (const c of columns) {
      if (!(c in this.sourceSchema()) && !this.hasResultColumn(c)) {
        // Allow selecting after prior select by checking evolving view
      }
    }
    const current = this.currentSchema();
    for (const c of columns) {
      if (!(c in current)) {
        throw new FrameQueryError(`Unknown column "${c}".`);
      }
    }
    return this.withOp({ type: 'select', columns }) as unknown as FrameQuery<Pick<S, K>>;
  }

  filter<K extends keyof S & string>(
    column: K,
    op: CompareOp,
    value: LiteralForKind<S[K] & ColumnKind>
  ): FrameQuery<S>;
  filter<K extends keyof S & string>(column: K, op: NullCheckOp): FrameQuery<S>;
  filter(
    column: string,
    op: FilterOp,
    value?: string | number | boolean | bigint | Date
  ): FrameQuery<S> {
    const schema = this.currentSchema();
    if (!(column in schema)) {
      throw new FrameQueryError(`Unknown column "${column}".`);
    }
    if (op === 'isNull' || op === 'isNotNull') {
      return this.withOp({ type: 'filter', column, op });
    }
    if (value === undefined) {
      throw new FrameQueryError(`Filter "${op}" requires a value.`);
    }
    const kind = schema[column];
    // Compile-time should prevent this; runtime for dynamic paths:
    if (
      (kind === 'string' && typeof value !== 'string') ||
      (kind === 'number' && typeof value !== 'number') ||
      (kind === 'boolean' && typeof value !== 'boolean') ||
      (kind === 'bigint' && typeof value !== 'bigint' && typeof value !== 'number') ||
      (kind === 'timestamp' && !(value instanceof Date) && typeof value !== 'string')
    ) {
      throw new FrameQueryError(
        `Incompatible comparison: column "${column}" is ${kind}, value is ${typeof value}.`
      );
    }
    const literal = literalFromValue(value as string | number | boolean | bigint | Date, kind);
    return this.withOp({ type: 'filter', column, op, literal });
  }

  groupBy<K extends keyof S & string>(...columns: K[]): FrameQueryGrouped<S, K> {
    const schema = this.currentSchema();
    for (const c of columns) {
      if (!(c in schema)) throw new FrameQueryError(`Unknown column "${c}".`);
    }
    const next = this.withOp({ type: 'groupBy', columns: [...columns] });
    return new FrameQueryGrouped(next._plan, next._source, columns);
  }

  sortBy<K extends keyof S & string>(column: K, direction: SortDirection = 'asc'): FrameQuery<S> {
    const schema = this.currentSchema();
    if (!(column in schema)) throw new FrameQueryError(`Unknown sort column "${column}".`);
    return this.withOp({ type: 'sort', sorts: [{ column, direction }] });
  }

  thenBy<K extends keyof S & string>(column: K, direction: SortDirection = 'asc'): FrameQuery<S> {
    const schema = this.currentSchema();
    if (!(column in schema)) throw new FrameQueryError(`Unknown sort column "${column}".`);
    const ops = [...this.plan.ops];
    const last = ops[ops.length - 1];
    if (last && last.type === 'sort') {
      const merged = {
        type: 'sort' as const,
        sorts: [...last.sorts, { column, direction }],
      };
      return new FrameQuery(
        {
          version: PLAN_VERSION,
          schema: { ...this.sourceSchema() },
          ops: [...ops.slice(0, -1), merged],
        },
        this.source
      ) as FrameQuery<S>;
    }
    return this.sortBy(column, direction);
  }

  limit(count: number): FrameQuery<S> {
    if (!Number.isInteger(count) || count < 0) {
      throw new FrameQueryError('limit must be a non-negative integer.');
    }
    return this.withOp({ type: 'limit', count });
  }

  /** Take the first count rows, or drop the last |count| rows for a negative count. */
  head(count = 5): FrameQuery<S> {
    assertSliceCount(count, 'head');
    return count >= 0 ? this.limit(count) : this.withOp({ type: 'slice', edge: 'head', count });
  }

  /** Take the last count rows in order, or drop the first |count| rows for a negative count. */
  tail(count = 5): FrameQuery<S> {
    assertSliceCount(count, 'tail');
    return count === 0 ? this.limit(0) : this.withOp({ type: 'slice', edge: 'tail', count });
  }

  async toRows(options?: ExecuteOptions): Promise<Array<RowOf<S>>> {
    const result = await executePlan(this.plan, this.source, options);
    return result.rows as Array<RowOf<S>>;
  }

  /** Compute one descriptive aggregate row in DuckDB after applying this query's operations. */
  summarizeNumericColumn(
    column: NumberColumnNames<S>,
    options?: Omit<ExecuteOptions, 'maxRows'>
  ): Promise<NumericColumnSummary> {
    return summarizeNumericColumn(this.plan, this.source, column, options);
  }

  toPlan(): QueryPlan {
    return clonePlan(this.plan);
  }

  toPlanJson(): unknown {
    return planToJson(this.plan);
  }

  serialize(): string {
    return serializePlan(this.plan);
  }

  async explain(): Promise<string> {
    return explainPlan(this.plan, this.source);
  }

  /** Current visible schema after ops (for runtime checks). */
  currentSchema(): SchemaMap {
    return resultSchemaOf({ ...this.plan, schema: this.sourceSchema() });
  }

  private hasResultColumn(c: string): boolean {
    return c in this.currentSchema();
  }

  /** @internal */
  get _source(): SourceBinding {
    return this.source;
  }

  /** @internal */
  get _plan(): QueryPlan {
    return this.plan;
  }
}

export class FrameQueryGrouped<S extends SchemaMap, K extends keyof S & string> {
  constructor(
    private readonly plan: QueryPlan,
    private readonly source: SourceBinding,
    private readonly keys: readonly K[]
  ) {}

  aggregate<A extends Record<string, { fn: 'sum' | 'count'; column?: string }>>(
    aggregations: A & {
      [Alias: string]: {
        fn: 'sum' | 'count';
        column?: (S[keyof S] extends NumericKinds ? keyof S & string : string) | string;
      };
    }
  ): FrameQuery<AggregateOut<S, K, A>> {
    // Walk without the trailing groupBy for column kinds available to aggregates
    const current = FrameQuery.fromPlanAndSource(
      { version: PLAN_VERSION, schema: this.source.schema, ops: this.plan.ops.slice(0, -1) },
      this.source
    ).currentSchema();

    for (const [alias, expr] of Object.entries(aggregations)) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(alias)) {
        throw new FrameQueryError(`Invalid aggregate alias "${alias}".`);
      }
      if (expr.fn === 'sum') {
        if (!expr.column) throw new FrameQueryError('sum() requires a column.');
        const kind = current[expr.column];
        if (kind !== 'number' && kind !== 'bigint') {
          throw new FrameQueryError(
            `sum() requires a numeric column; "${expr.column}" is ${kind ?? 'unknown'}.`
          );
        }
      }
      if (expr.fn === 'count' && expr.column && !(expr.column in current)) {
        throw new FrameQueryError(`Unknown column "${expr.column}" in count().`);
      }
    }

    const nextOps = [
      ...this.plan.ops,
      {
        type: 'aggregate' as const,
        aggregations: Object.fromEntries(
          Object.entries(aggregations).map(([alias, expr]) => {
            if (expr.fn === 'count') {
              return [
                alias,
                expr.column
                  ? { fn: 'count' as const, column: expr.column }
                  : { fn: 'count' as const },
              ];
            }
            return [alias, { fn: 'sum' as const, column: expr.column! }];
          })
        ),
      },
    ];

    return FrameQuery.fromPlanAndSource(
      { version: PLAN_VERSION, schema: this.source.schema, ops: nextOps },
      this.source
    ) as FrameQuery<AggregateOut<S, K, A>>;
  }
}

type AggregateOut<
  S extends SchemaMap,
  K extends keyof S & string,
  A extends Record<string, { fn: 'sum' | 'count'; column?: string }>,
> = {
  [P in K]: S[P];
} & {
  [Alias in keyof A]: A[Alias] extends { fn: 'count' }
    ? 'bigint'
    : A[Alias] extends { fn: 'sum'; column: infer C }
      ? C extends keyof S
        ? S[C]
        : never
      : never;
};

/** Create a frame from JavaScript records. */
export function frame<R extends AnyRow>(
  rows: R[],
  schema?: FrameSchema | SchemaMap
): FrameQuery<SchemaFromRows<R>> {
  const schemaMap = normalizeSchema(schema, rows);
  const source: SourceBinding = { type: 'records', rows, schema: schemaMap };
  const plan: QueryPlan = { version: PLAN_VERSION, schema: schemaMap, ops: [] };
  return FrameQuery.fromPlanAndSource(plan, source) as FrameQuery<SchemaFromRows<R>>;
}

export function fromCsv(path: string, options: { schema: FrameSchema | SchemaMap }): FrameQuery {
  if (!options?.schema) {
    throw new FrameSchemaError('CSV sources require an explicit schema in v1.');
  }
  const schemaMap = normalizeSchema(options.schema, undefined);
  const source: SourceBinding = { type: 'csv', path, schema: schemaMap };
  const plan: QueryPlan = { version: PLAN_VERSION, schema: schemaMap, ops: [] };
  return FrameQuery.fromPlanAndSource(plan, source);
}

export function fromParquet(
  path: string,
  options?: { schema?: FrameSchema | SchemaMap }
): FrameQuery {
  let schemaMap: SchemaMap;
  if (options?.schema) {
    schemaMap = normalizeSchema(options.schema, undefined);
  } else {
    // Minimal default — caller should pass schema for typed usage.
    // Runtime will read parquet; schema used for result conversion.
    schemaMap = {};
  }
  const source: SourceBinding = { type: 'parquet', path, schema: schemaMap };
  const plan: QueryPlan = { version: PLAN_VERSION, schema: schemaMap, ops: [] };
  return FrameQuery.fromPlanAndSource(plan, source);
}

function normalizeSchema(
  schema: FrameSchema | SchemaMap | undefined,
  rows: AnyRow[] | undefined
): SchemaMap {
  if (schema) {
    if (isFrameSchemaArray(schema)) return schemaFromDefs(schema);
    return { ...schema };
  }
  if (!rows) {
    throw new FrameSchemaError('Schema is required.');
  }
  return inferSchemaFromRows(rows);
}

function isFrameSchemaArray(schema: FrameSchema | SchemaMap): schema is FrameSchema {
  return Array.isArray(schema);
}

type SchemaFromRows<R extends AnyRow> = {
  [K in keyof R]-?: NonNullable<R[K]> extends bigint
    ? 'bigint'
    : NonNullable<R[K]> extends number
      ? 'number'
      : NonNullable<R[K]> extends boolean
        ? 'boolean'
        : NonNullable<R[K]> extends Date
          ? 'timestamp'
          : NonNullable<R[K]> extends string
            ? 'string'
            : ColumnKind;
};

/** Distributive literal type for a column kind (or union of kinds). */
type LiteralForKind<K extends ColumnKind> = K extends 'string'
  ? string
  : K extends 'number'
    ? number
    : K extends 'boolean'
      ? boolean
      : K extends 'bigint'
        ? bigint
        : K extends 'timestamp'
          ? Date | string
          : never;
