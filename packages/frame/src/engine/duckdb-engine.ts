/**
 * DuckDB Neo execution engine.
 * Owns connections and temporary tables; releases resources on success, error, and cancel.
 */

import { DuckDBConnection, DuckDBInstance, timestampValueFromDate } from '@duckdb/node-api';
import type { DuckDBAppender } from '@duckdb/node-api';
import { compilePlan, createTableDdl, quoteIdent, sourceRelationSql } from '../compile/duckdb-sql';
import type { CompiledQuery } from '../compile/duckdb-sql';
import { compileNumericSummary } from '../compile/numeric-summary';
import type { NumericColumnSummary } from '../compile/numeric-summary';
import type { QueryPlan, SourceBinding } from '../plan';
import type { ColumnKind, FrameValue, SchemaMap } from '../schema';
import { FrameQueryError, hasColumn } from '../schema';

export type ExecuteOptions = {
  maxRows?: number;
  memoryLimit?: string;
  threads?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
};

export type ExecuteResult = {
  rows: Record<string, FrameValue>[];
  schema: SchemaMap;
  sql: string;
};

let sharedInstance: DuckDBInstance | null = null;

async function getInstance(): Promise<DuckDBInstance> {
  if (!sharedInstance) {
    sharedInstance = await DuckDBInstance.create(':memory:');
  }
  return sharedInstance;
}

export async function resetEngine(): Promise<void> {
  if (sharedInstance) {
    try {
      sharedInstance.closeSync();
    } catch {
      /* ignore */
    }
    sharedInstance = null;
  }
}

export function executePlan(
  plan: QueryPlan,
  source: SourceBinding,
  options: ExecuteOptions = {}
): Promise<ExecuteResult> {
  return runQuery(source, options, (sourceSql) => compilePlan(plan, sourceSql));
}

export async function summarizeNumericColumn(
  plan: QueryPlan,
  source: SourceBinding,
  column: string,
  options: Omit<ExecuteOptions, 'maxRows'> = {}
): Promise<NumericColumnSummary> {
  const result = await runQuery(source, { ...options, maxRows: undefined }, (sourceSql) =>
    compileNumericSummary(plan, sourceSql, column)
  );
  return result.rows[0] as NumericColumnSummary;
}

async function runQuery(
  source: SourceBinding,
  options: ExecuteOptions,
  compile: (sourceSql: string) => CompiledQuery
): Promise<ExecuteResult> {
  const instance = await getInstance();
  const connection = await instance.connect();
  const tempTables: string[] = [];
  let abortHandler: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    if (options.memoryLimit) {
      await connection.run(`SET memory_limit = '${options.memoryLimit.replace(/'/g, "''")}'`);
    }
    if (options.threads !== undefined) {
      await connection.run(`SET threads = ${Number(options.threads)}`);
    }

    const controller = new AbortController();
    if (options.signal) {
      if (options.signal.aborted) throw new FrameQueryError('Query cancelled.');
      abortHandler = (): void => {
        controller.abort();
        try {
          connection.interrupt();
        } catch {
          /* ignore */
        }
      };
      options.signal.addEventListener('abort', abortHandler, { once: true });
    }
    if (options.timeoutMs !== undefined) {
      timer = setTimeout(() => {
        controller.abort();
        try {
          connection.interrupt();
        } catch {
          /* ignore */
        }
      }, options.timeoutMs);
    }

    let sourceSql: string;
    if (source.type === 'records') {
      const tableName = `hf_tmp_${randomId()}`;
      tempTables.push(tableName);
      await ingestRecords(connection, tableName, source.rows, source.schema);
      sourceSql = quoteIdent(tableName);
    } else if (source.type === 'csv') {
      sourceSql = sourceRelationSql({
        type: 'csv',
        path: source.path,
        schema: source.schema,
      });
    } else {
      sourceSql = sourceRelationSql({
        type: 'parquet',
        path: source.path,
        schema: source.schema,
      });
    }

    const compiled = compile(sourceSql);
    const params = compiled.params.map(toDuckParam);
    const reader = await connection.runAndReadAll(compiled.sql, params);
    const rows = materializeRows(reader.getRowsJS(), reader.columnNames(), compiled.resultSchema);

    if (controller.signal.aborted) {
      throw new FrameQueryError('Query cancelled.');
    }

    const capped =
      options.maxRows !== undefined && rows.length > options.maxRows
        ? rows.slice(0, options.maxRows)
        : rows;

    return { rows: capped, schema: compiled.resultSchema, sql: compiled.sql };
  } finally {
    if (timer) clearTimeout(timer);
    if (abortHandler && options.signal) {
      options.signal.removeEventListener('abort', abortHandler);
    }
    for (const t of tempTables) {
      try {
        await connection.run(`DROP TABLE IF EXISTS ${quoteIdent(t)}`);
      } catch {
        /* ignore */
      }
    }
    try {
      connection.closeSync();
    } catch {
      /* ignore */
    }
  }
}

export async function explainPlan(plan: QueryPlan, source: SourceBinding): Promise<string> {
  const instance = await getInstance();
  const connection = await instance.connect();
  const tempTables: string[] = [];
  try {
    let sourceSql: string;
    if (source.type === 'records') {
      const tableName = `hf_tmp_${randomId()}`;
      tempTables.push(tableName);
      await ingestRecords(connection, tableName, source.rows, source.schema);
      sourceSql = quoteIdent(tableName);
    } else if (source.type === 'csv') {
      sourceSql = sourceRelationSql({ type: 'csv', path: source.path, schema: source.schema });
    } else {
      sourceSql = sourceRelationSql({
        type: 'parquet',
        path: source.path,
        schema: source.schema,
      });
    }
    const compiled = compilePlan(plan, sourceSql);
    const reader = await connection.runAndReadAll(
      `EXPLAIN ${compiled.sql}`,
      compiled.params.map(toDuckParam)
    );
    const rows = reader.getRowsJS();
    return rows.map((r) => r.map(String).join(' ')).join('\n');
  } finally {
    for (const t of tempTables) {
      try {
        await connection.run(`DROP TABLE IF EXISTS ${quoteIdent(t)}`);
      } catch {
        /* ignore */
      }
    }
    try {
      connection.closeSync();
    } catch {
      /* ignore */
    }
  }
}

export async function ingestRecordsOnly(
  rows: Record<string, unknown>[],
  schema: SchemaMap
): Promise<{ tableName: string; connection: DuckDBConnection; dispose: () => Promise<void> }> {
  const instance = await getInstance();
  const connection = await instance.connect();
  const tableName = `hf_bench_${randomId()}`;
  await ingestRecords(connection, tableName, rows, schema);
  return {
    tableName,
    connection,
    dispose: async (): Promise<void> => {
      try {
        await connection.run(`DROP TABLE IF EXISTS ${quoteIdent(tableName)}`);
      } catch {
        /* ignore */
      }
      try {
        connection.closeSync();
      } catch {
        /* ignore */
      }
    },
  };
}

async function ingestRecords(
  connection: DuckDBConnection,
  tableName: string,
  rows: Record<string, unknown>[],
  schema: SchemaMap
): Promise<void> {
  await connection.run(createTableDdl(tableName, schema));
  if (rows.length === 0) return;

  const columns = Object.keys(schema);
  const appender = await connection.createAppender(tableName);
  try {
    for (const row of rows) {
      for (const col of columns) {
        appendValue(appender, schema[col], row[col]);
      }
      appender.endRow();
    }
    appender.flushSync();
  } finally {
    try {
      appender.closeSync();
    } catch {
      /* ignore */
    }
  }
}

function appendValue(appender: DuckDBAppender, kind: ColumnKind, raw: unknown): void {
  if (raw === null || raw === undefined) {
    appender.appendNull();
    return;
  }
  switch (kind) {
    case 'string':
      appender.appendVarchar(String(raw));
      break;
    case 'number':
      appender.appendDouble(Number(raw));
      break;
    case 'boolean':
      appender.appendBoolean(Boolean(raw));
      break;
    case 'bigint':
      appender.appendBigInt(typeof raw === 'bigint' ? raw : BigInt(raw as number | string));
      break;
    case 'timestamp': {
      const d = raw instanceof Date ? raw : new Date(String(raw));
      appender.appendTimestamp(timestampValueFromDate(d));
      break;
    }
    default: {
      const _exhaustive: never = kind;
      throw new FrameQueryError(`Unsupported kind ${_exhaustive}`);
    }
  }
}

function toDuckParam(value: unknown): null | boolean | number | bigint | string {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    // Bind timestamps as ISO strings; DuckDB casts in comparisons against TIMESTAMP cols
    return value.toISOString();
  }
  if (
    typeof value === 'boolean' ||
    typeof value === 'number' ||
    typeof value === 'bigint' ||
    typeof value === 'string'
  ) {
    return value;
  }
  return String(value);
}

function materializeRows(
  rawRows: unknown[][],
  names: string[],
  schema: SchemaMap
): Record<string, FrameValue>[] {
  const kinds = names.map((name) => (hasColumn(schema, name) ? schema[name] : undefined));
  const out: Record<string, FrameValue>[] = [];
  for (const raw of rawRows) {
    out.push(
      Object.fromEntries(
        names.map((name, i) => {
          const kind = kinds[i] ?? inferKindFromValue(raw[i]);
          return [name, convertCell(raw[i], kind)];
        })
      )
    );
  }
  return out;
}

function inferKindFromValue(v: unknown): ColumnKind {
  if (typeof v === 'bigint') return 'bigint';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'boolean';
  if (v instanceof Date) return 'timestamp';
  return 'string';
}

function convertCell(value: unknown, kind: ColumnKind): FrameValue {
  if (value === null || value === undefined) return null;

  if (typeof value === 'object' && value !== null) {
    if ('micros' in (value as object)) {
      const micros = (value as { micros: bigint }).micros;
      return new Date(Number(micros / 1000n));
    }
    if ('milliseconds' in (value as object)) {
      return new Date(Number((value as { milliseconds: bigint }).milliseconds));
    }
  }

  switch (kind) {
    case 'bigint':
      if (typeof value === 'bigint') return value;
      if (typeof value === 'number') return BigInt(Math.trunc(value));
      if (typeof value === 'string') return BigInt(value);
      return BigInt(String(value));
    case 'number':
      return typeof value === 'number' ? value : Number(value);
    case 'boolean':
      return Boolean(value);
    case 'timestamp':
      if (value instanceof Date) return value;
      return new Date(String(value));
    case 'string':
      return String(value);
    default:
      return value as FrameValue;
  }
}

function randomId(): string {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
