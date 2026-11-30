/**
 * Compile an immutable QueryPlan into one DuckDB SQL query.
 * Nested subqueries preserve operation order (e.g. limit before filter).
 */

import type { PlanOp, QueryPlan, TypedLiteral } from '../plan';
import { assertSliceCount, resultSchemaOf } from '../plan';
import type { ColumnKind, SchemaMap } from '../schema';
import { FrameQueryError, duckTypeForKind } from '../schema';

export type CompiledQuery = {
  sql: string;
  params: unknown[];
  resultSchema: SchemaMap;
};

export function quoteIdent(name: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new FrameQueryError(`Unsafe identifier: ${name}`);
  }
  return `"${name.replace(/"/g, '""')}"`;
}

export function compilePlan(plan: QueryPlan, sourceSql: string): CompiledQuery {
  // sourceSql is a relation expression (table, read_csv(...), read_parquet(...)).
  let current = `SELECT * FROM ${sourceSql}`;
  let schema: SchemaMap = { ...plan.schema };
  let params: unknown[] = [];
  let pendingGroup: string[] | null = null;
  let aliasCounter = 0;

  const wrap = (inner: string, selectList: string, where?: string, extras?: string): string => {
    const a = `q${aliasCounter++}`;
    const whereClause = where ? ` WHERE ${where}` : '';
    const extra = extras ? ` ${extras}` : '';
    return `SELECT ${selectList} FROM (${inner}) AS ${a}${whereClause}${extra}`;
  };

  // groupBy alone does not emit SQL until aggregate arrives — buffer it.
  for (const op of plan.ops) {
    if (op.type === 'groupBy') {
      pendingGroup = [...op.columns];
      for (const c of op.columns) {
        if (!(c in schema)) throw new FrameQueryError(`Unknown column "${c}".`);
      }
      continue;
    }

    const compiled = compileOp(op, schema, pendingGroup);
    pendingGroup = compiled.nextGroup;

    if (compiled.params.length) {
      params = params.concat(compiled.params);
    }

    current = wrap(current, compiled.selectList, compiled.where, compiled.extras);
    schema = compiled.nextSchema;
  }

  return {
    sql: current,
    params,
    resultSchema: resultSchemaOf(plan),
  };
}

type OpCompile = {
  selectList: string;
  where?: string;
  extras?: string;
  params: unknown[];
  nextSchema: SchemaMap;
  nextGroup: string[] | null;
};

function compileOp(op: PlanOp, schema: SchemaMap, pendingGroup: string[] | null): OpCompile {
  switch (op.type) {
    case 'select': {
      for (const c of op.columns) {
        if (!(c in schema)) throw new FrameQueryError(`Unknown column "${c}".`);
      }
      const next = Object.fromEntries(op.columns.map((column) => [column, schema[column]]));
      return {
        selectList: op.columns
          .map((column) => {
            const identifier = quoteIdent(column);
            return `${identifier} AS ${identifier}`;
          })
          .join(', '),
        params: [],
        nextSchema: next,
        nextGroup: pendingGroup,
      };
    }
    case 'filter': {
      if (!(op.column in schema)) {
        throw new FrameQueryError(`Unknown column "${op.column}".`);
      }
      const col = quoteIdent(op.column);
      if (op.op === 'isNull') {
        return {
          selectList: '*',
          where: `${col} IS NULL`,
          params: [],
          nextSchema: schema,
          nextGroup: pendingGroup,
        };
      }
      if (op.op === 'isNotNull') {
        return {
          selectList: '*',
          where: `${col} IS NOT NULL`,
          params: [],
          nextSchema: schema,
          nextGroup: pendingGroup,
        };
      }
      if (!op.literal) throw new FrameQueryError('Comparison filter requires a literal.');
      assertComparable(schema[op.column], op.literal);
      const sqlOp = compareSql(op.op);
      return {
        selectList: '*',
        where: `${col} ${sqlOp} ?`,
        params: [literalParam(op.literal)],
        nextSchema: schema,
        nextGroup: pendingGroup,
      };
    }
    case 'groupBy': {
      // Handled in compilePlan loop (buffered until aggregate).
      for (const c of op.columns) {
        if (!(c in schema)) throw new FrameQueryError(`Unknown column "${c}".`);
      }
      return {
        selectList: '*',
        params: [],
        nextSchema: schema,
        nextGroup: [...op.columns],
      };
    }
    case 'aggregate': {
      const keys = pendingGroup ?? [];
      const parts: string[] = keys.map(quoteIdent);
      const next = keys.map((column): [string, ColumnKind] => [column, schema[column]]);

      for (const [alias, expr] of Object.entries(op.aggregations)) {
        if (expr.fn === 'count') {
          // COUNT(*) counts rows even when a measure is null.
          const arg = expr.column ? quoteIdent(expr.column) : '*';
          parts.push(`COUNT(${arg}) AS ${quoteIdent(alias)}`);
          next.push([alias, 'bigint']);
        } else if (expr.fn === 'sum') {
          const colKind = schema[expr.column];
          if (colKind !== 'number' && colKind !== 'bigint') {
            throw new FrameQueryError(
              `sum() requires a numeric column; "${expr.column}" is ${colKind}.`
            );
          }
          parts.push(`SUM(${quoteIdent(expr.column)}) AS ${quoteIdent(alias)}`);
          next.push([alias, colKind]);
        }
      }

      const groupBy = keys.length > 0 ? `GROUP BY ${keys.map(quoteIdent).join(', ')}` : undefined;

      return {
        selectList: parts.join(', '),
        extras: groupBy,
        params: [],
        nextSchema: Object.fromEntries(next),
        nextGroup: null,
      };
    }
    case 'sort': {
      if (op.sorts.length === 0) {
        return {
          selectList: '*',
          params: [],
          nextSchema: schema,
          nextGroup: pendingGroup,
        };
      }
      const order = op.sorts
        .map((s) => {
          if (!(s.column in schema) && pendingGroup === null) {
            // After aggregation, schema should already include aliases.
            if (!(s.column in schema)) {
              throw new FrameQueryError(`Unknown sort column "${s.column}".`);
            }
          }
          if (!(s.column in schema)) {
            throw new FrameQueryError(`Unknown sort column "${s.column}".`);
          }
          const dir = s.direction === 'desc' ? 'DESC' : 'ASC';
          return `${quoteIdent(s.column)} ${dir} NULLS LAST`;
        })
        .join(', ');
      return {
        selectList: '*',
        extras: `ORDER BY ${order}`,
        params: [],
        nextSchema: schema,
        nextGroup: pendingGroup,
      };
    }
    case 'limit': {
      if (!Number.isInteger(op.count) || op.count < 0) {
        throw new FrameQueryError('limit must be a non-negative integer.');
      }
      return {
        selectList: '*',
        extras: `LIMIT ${op.count}`,
        params: [],
        nextSchema: schema,
        nextGroup: pendingGroup,
      };
    }
    case 'slice': {
      const { edge, count } = op;
      assertSliceCount(count, edge);
      return {
        selectList: '*',
        extras: sliceSql(edge, count),
        params: [],
        nextSchema: schema,
        nextGroup: pendingGroup,
      };
    }
    default: {
      const _exhaustive: never = op;
      return _exhaustive;
    }
  }
}

function sliceSql(edge: 'head' | 'tail', count: number): string {
  if (count === 0 || (edge === 'head' && count > 0)) return `LIMIT ${count}`;
  if (edge === 'tail' && count < 0) return `OFFSET ${-count}`;

  // Number the incoming rows before dropping either end of the current result.
  const rowNumber = 'ROW_NUMBER() OVER ()';
  const comparison = edge === 'head' ? '<=' : '>';
  return `QUALIFY ${rowNumber} ${comparison} COUNT(*) OVER () - ${Math.abs(count)} ORDER BY ${rowNumber}`;
}

function compareSql(op: 'eq' | 'neq' | 'lt' | 'lte' | 'gt' | 'gte'): string {
  switch (op) {
    case 'eq':
      return '=';
    case 'neq':
      return '<>';
    case 'lt':
      return '<';
    case 'lte':
      return '<=';
    case 'gt':
      return '>';
    case 'gte':
      return '>=';
    default: {
      const _exhaustive: never = op;
      return _exhaustive;
    }
  }
}

function assertComparable(columnKind: string, literal: TypedLiteral): void {
  if (literal.kind !== columnKind) {
    throw new FrameQueryError(
      `Incompatible comparison: column is ${columnKind}, literal is ${literal.kind}.`
    );
  }
}

function literalParam(literal: TypedLiteral): unknown {
  switch (literal.kind) {
    case 'string':
      return literal.value;
    case 'number':
      return literal.value;
    case 'boolean':
      return literal.value;
    case 'bigint':
      return BigInt(literal.value);
    case 'timestamp':
      return new Date(literal.value);
    default: {
      const _exhaustive: never = literal;
      return _exhaustive;
    }
  }
}

/** Build a CREATE TABLE / read_csv / read_parquet source expression. */
export function sourceRelationSql(
  source:
    | { type: 'table'; name: string }
    | { type: 'csv'; path: string; schema: SchemaMap }
    | { type: 'parquet'; path: string; schema: SchemaMap }
): string {
  if (source.type === 'table') {
    return quoteIdent(source.name);
  }
  if (source.type === 'csv') {
    const escaped = escapeStringLiteral(source.path);
    return `read_csv(${escaped}, header=true, columns={${Object.entries(source.schema)
      .map(([n, k]) => `'${n.replace(/'/g, "''")}': '${duckTypeForKind(k)}'`)
      .join(', ')}})`;
  }
  const escaped = escapeStringLiteral(source.path);
  return `read_parquet(${escaped})`;
}

function escapeStringLiteral(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

export function createTableDdl(tableName: string, schema: SchemaMap): string {
  const cols = Object.entries(schema)
    .map(([n, k]) => `${quoteIdent(n)} ${duckTypeForKind(k)}`)
    .join(', ');
  return `CREATE TABLE ${quoteIdent(tableName)} (${cols})`;
}
