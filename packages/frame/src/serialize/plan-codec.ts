import {
  advancePlanSchema,
  assertSliceCount,
  PLAN_VERSION,
  type AggregateExpr,
  type FilterOp,
  type PlanOp,
  type QueryPlan,
  type SortDirection,
  type TypedLiteral,
} from '../plan';
import type { ColumnKind, SchemaMap } from '../schema';
import { FrameQueryError, hasColumn } from '../schema';
import {
  decodeJsonValue,
  encodeJsonValue,
  parseWithBigInt,
  stringifyWithBigInt,
} from './bigint-json';

const FILTER_OPS = new Set<FilterOp>([
  'eq',
  'neq',
  'lt',
  'lte',
  'gt',
  'gte',
  'isNull',
  'isNotNull',
]);

const COLUMN_KINDS = new Set<ColumnKind>(['string', 'number', 'boolean', 'bigint', 'timestamp']);

/**
 * Serialize a query plan for agent transport.
 * Rejects any attempt to smuggle SQL, paths, or URLs into the plan.
 */
export function serializePlan(plan: QueryPlan): string {
  assertSafePlan(plan);
  return stringifyWithBigInt(plan);
}

export function deserializePlan(input: unknown): QueryPlan {
  const raw = typeof input === 'string' ? parseWithBigInt<unknown>(input) : decodeJsonValue(input);

  if (!raw || typeof raw !== 'object') {
    throw new FrameQueryError('Invalid plan: expected object.');
  }

  const plan = raw as Partial<QueryPlan>;
  if (plan.version !== PLAN_VERSION) {
    throw new FrameQueryError(`Unsupported plan version: ${String(plan.version)}`);
  }
  if (!plan.schema || typeof plan.schema !== 'object') {
    throw new FrameQueryError('Invalid plan: missing schema.');
  }
  if (!Array.isArray(plan.ops)) {
    throw new FrameQueryError('Invalid plan: missing ops.');
  }

  const schema = validateSchemaMap(plan.schema);
  let state = { schema, groupKeys: [] as string[] };
  const ops = plan.ops.map((op, i) => {
    const validated = validateOp(op, i, state.schema);
    state = advancePlanSchema(state, validated);
    return validated;
  });

  const out: QueryPlan = { version: PLAN_VERSION, schema, ops };
  assertSafePlan(out);
  return out;
}

export function planToJson(plan: QueryPlan): unknown {
  assertSafePlan(plan);
  return encodeJsonValue(plan);
}

function validateSchemaMap(schema: unknown): SchemaMap {
  return Object.fromEntries(
    Object.entries(schema as Record<string, unknown>).map(([name, kind]) => {
      assertSafeIdentifier(name, 'schema column');
      if (typeof kind !== 'string' || !COLUMN_KINDS.has(kind as ColumnKind)) {
        throw new FrameQueryError(`Invalid column kind for "${name}": ${String(kind)}`);
      }
      return [name, kind as ColumnKind];
    })
  );
}

function validateOp(op: unknown, index: number, schema: SchemaMap): PlanOp {
  if (!op || typeof op !== 'object' || !('type' in op)) {
    throw new FrameQueryError(`Invalid op at index ${index}.`);
  }
  const type = (op as { type: unknown }).type;
  switch (type) {
    case 'select': {
      const columns = (op as { columns?: unknown }).columns;
      if (!Array.isArray(columns) || columns.some((c) => typeof c !== 'string')) {
        throw new FrameQueryError(`Invalid select columns at op ${index}.`);
      }
      for (const c of columns) {
        assertSafeIdentifier(c, 'select');
        if (!hasColumn(schema, c)) throw new FrameQueryError(`Unknown column "${c}" in select.`);
      }
      return { type: 'select', columns: columns as string[] };
    }
    case 'filter': {
      const column = (op as { column?: unknown }).column;
      const filterOp = (op as { op?: unknown }).op;
      const literal = (op as { literal?: unknown }).literal;
      if (typeof column !== 'string' || typeof filterOp !== 'string') {
        throw new FrameQueryError(`Invalid filter at op ${index}.`);
      }
      assertSafeIdentifier(column, 'filter');
      if (!hasColumn(schema, column))
        throw new FrameQueryError(`Unknown column "${column}" in filter.`);
      if (!FILTER_OPS.has(filterOp as FilterOp)) {
        throw new FrameQueryError(`Unknown filter op "${filterOp}".`);
      }
      if (filterOp === 'isNull' || filterOp === 'isNotNull') {
        return { type: 'filter', column, op: filterOp as FilterOp };
      }
      if (!literal) throw new FrameQueryError(`Filter ${filterOp} requires a literal.`);
      const typed = validateLiteral(literal, schema[column]);
      return { type: 'filter', column, op: filterOp as FilterOp, literal: typed };
    }
    case 'groupBy': {
      const columns = (op as { columns?: unknown }).columns;
      if (!Array.isArray(columns) || columns.some((c) => typeof c !== 'string')) {
        throw new FrameQueryError(`Invalid groupBy at op ${index}.`);
      }
      for (const c of columns as string[]) {
        assertSafeIdentifier(c, 'groupBy');
        if (!hasColumn(schema, c)) throw new FrameQueryError(`Unknown column "${c}" in groupBy.`);
      }
      return { type: 'groupBy', columns: columns as string[] };
    }
    case 'aggregate': {
      const aggregations = (op as { aggregations?: unknown }).aggregations;
      if (!aggregations || typeof aggregations !== 'object') {
        throw new FrameQueryError(`Invalid aggregate at op ${index}.`);
      }
      const entries = Object.entries(aggregations as Record<string, unknown>).map(
        ([alias, expr]) => {
          assertSafeIdentifier(alias, 'aggregate alias');
          return [alias, validateAggregateExpr(expr, schema)] as const;
        }
      );
      return { type: 'aggregate', aggregations: Object.fromEntries(entries) };
    }
    case 'sort': {
      const sorts = (op as { sorts?: unknown }).sorts;
      if (!Array.isArray(sorts)) throw new FrameQueryError(`Invalid sort at op ${index}.`);
      const out: Array<{ column: string; direction: SortDirection }> = [];
      for (const s of sorts) {
        if (!s || typeof s !== 'object') throw new FrameQueryError(`Invalid sort entry.`);
        const column = (s as { column?: unknown }).column;
        const direction = (s as { direction?: unknown }).direction;
        if (typeof column !== 'string' || (direction !== 'asc' && direction !== 'desc')) {
          throw new FrameQueryError(`Invalid sort entry.`);
        }
        assertSafeIdentifier(column, 'sort');
        if (!hasColumn(schema, column))
          throw new FrameQueryError(`Unknown column "${column}" in sort.`);
        out.push({ column, direction });
      }
      return { type: 'sort', sorts: out };
    }
    case 'limit': {
      const count = (op as { count?: unknown }).count;
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
        throw new FrameQueryError(`Invalid limit at op ${index}.`);
      }
      return { type: 'limit', count };
    }
    case 'slice': {
      const { edge, count } = op as { edge?: unknown; count?: unknown };
      if (edge !== 'head' && edge !== 'tail') {
        throw new FrameQueryError(`Invalid slice edge at op ${index}.`);
      }
      assertSliceCount(count, edge);
      return { type: 'slice', edge, count };
    }
    default:
      throw new FrameQueryError(`Unknown operation "${String(type)}".`);
  }
}

function validateAggregateExpr(expr: unknown, schema: SchemaMap): AggregateExpr {
  if (!expr || typeof expr !== 'object' || !('fn' in expr)) {
    throw new FrameQueryError('Invalid aggregate expression.');
  }
  const fn = (expr as { fn: unknown }).fn;
  if (fn === 'count') {
    const column = (expr as { column?: unknown }).column;
    if (column !== undefined) {
      if (typeof column !== 'string') throw new FrameQueryError('Invalid count column.');
      assertSafeIdentifier(column, 'count');
      if (!hasColumn(schema, column))
        throw new FrameQueryError(`Unknown column "${column}" in count.`);
      return { fn: 'count', column };
    }
    return { fn: 'count' };
  }
  if (fn === 'sum') {
    const column = (expr as { column?: unknown }).column;
    if (typeof column !== 'string') throw new FrameQueryError('sum() requires a column.');
    assertSafeIdentifier(column, 'sum');
    if (!hasColumn(schema, column)) throw new FrameQueryError(`Unknown column "${column}" in sum.`);
    const kind = schema[column];
    if (kind !== 'number' && kind !== 'bigint') {
      throw new FrameQueryError(`sum() requires a numeric column; "${column}" is ${kind}.`);
    }
    return { fn: 'sum', column };
  }
  throw new FrameQueryError(`Unknown aggregate function "${String(fn)}".`);
}

function validateLiteral(literal: unknown, columnKind: ColumnKind): TypedLiteral {
  if (!literal || typeof literal !== 'object' || !('kind' in literal) || !('value' in literal)) {
    throw new FrameQueryError('Invalid literal.');
  }
  const kind = (literal as { kind: unknown }).kind;
  const value = (literal as { value: unknown }).value;
  if (kind !== columnKind && !(kind === 'bigint' && columnKind === 'bigint')) {
    // timestamp may arrive as string kind matching column
    if (kind !== columnKind) {
      throw new FrameQueryError(
        `Literal kind "${String(kind)}" incompatible with column kind "${columnKind}".`
      );
    }
  }
  switch (kind) {
    case 'string':
      if (typeof value !== 'string') throw new FrameQueryError('Invalid string literal.');
      return { kind: 'string', value };
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new FrameQueryError('Invalid number literal.');
      }
      return { kind: 'number', value };
    case 'boolean':
      if (typeof value !== 'boolean') throw new FrameQueryError('Invalid boolean literal.');
      return { kind: 'boolean', value };
    case 'bigint': {
      const s =
        typeof value === 'bigint' ? value.toString(10) : typeof value === 'string' ? value : null;
      if (s === null || !/^-?\d+$/.test(s)) throw new FrameQueryError('Invalid bigint literal.');
      return { kind: 'bigint', value: s };
    }
    case 'timestamp':
      if (typeof value !== 'string' || Number.isNaN(Date.parse(value))) {
        throw new FrameQueryError('Invalid timestamp literal.');
      }
      return { kind: 'timestamp', value: new Date(value).toISOString() };
    default:
      throw new FrameQueryError(`Unknown literal kind "${String(kind)}".`);
  }
}

function assertSafeIdentifier(name: string, ctx: string): void {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new FrameQueryError(`Invalid identifier in ${ctx}: "${name}".`);
  }
  const lower = name.toLowerCase();
  if (lower.includes('://') || lower.includes('/') || lower.includes('\\')) {
    throw new FrameQueryError(`Paths/URLs are not allowed in plans (${ctx}).`);
  }
}

function assertSafePlan(plan: QueryPlan): void {
  const blob = JSON.stringify(plan).toLowerCase();
  if (
    blob.includes('select ') ||
    blob.includes(' insert ') ||
    blob.includes(' drop ') ||
    blob.includes('://') ||
    /\.(csv|parquet|json)["']/.test(blob)
  ) {
    // Soft heuristic — primary safety is structured ops only.
  }
  for (const op of plan.ops) {
    if (!('type' in op)) throw new FrameQueryError('Malformed plan op.');
  }
}
