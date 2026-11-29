/**
 * Host-side dataset registry for agent tools.
 * Merchant/tenant scope is applied by the host before plan execution.
 */

import { encodeJsonValue, decodeJsonValue } from './serialize/bigint-json';
import { executePlan, type ExecuteOptions, type ExecuteResult } from './engine/duckdb-engine';
import { literalFromValue, type PlanOp, type QueryPlan, type SourceBinding } from './plan';
import type { FrameValue, SchemaMap } from './schema';
import { FrameQueryError, hasColumn } from './schema';
import { deserializePlan, planToJson } from './serialize/plan-codec';

export type RegisteredDataset = {
  id: string;
  source: SourceBinding;
  /** Source columns visible to the caller after host scoping. */
  allowedColumns: string[];
  /** Optional pre-applied merchant/tenant filter injected by the host. */
  scope?: {
    column: string;
    value: string | number | boolean | bigint;
  };
};

export type QueryToolRequest = {
  datasetId: string;
  plan: unknown;
};

export type QueryToolResponse = {
  schema: SchemaMap;
  rows: Record<string, unknown>[];
  /** Caller-visible plan with the row limit applied. */
  normalizedPlan: unknown;
};

export class DatasetRegistry {
  private readonly datasets = new Map<string, RegisteredDataset>();

  register(dataset: RegisteredDataset): void {
    if (!dataset.id || typeof dataset.id !== 'string') {
      throw new FrameQueryError('dataset id is required.');
    }
    this.datasets.set(dataset.id, dataset);
  }

  get(id: string): RegisteredDataset | undefined {
    return this.datasets.get(id);
  }

  unregister(id: string): void {
    this.datasets.delete(id);
  }
}

export type RunRegisteredOptions = ExecuteOptions & {
  /** Hard cap on returned rows (default 100). */
  outputLimit?: number;
};

/**
 * Execute a serialized agent plan against a registered dataset.
 * Rejects unknown datasets, inaccessible columns, invalid literals,
 * arbitrary SQL, paths, URLs, and unknown operations.
 */
export async function runRegisteredQuery(
  registry: DatasetRegistry,
  request: QueryToolRequest,
  options: RunRegisteredOptions = {}
): Promise<QueryToolResponse> {
  const dataset = registry.get(request.datasetId);
  if (!dataset) {
    throw new FrameQueryError(`Unknown dataset "${request.datasetId}".`);
  }

  const plan = deserializePlan(request.plan);
  const allowedSchema = registeredSchema(dataset);
  for (const [column, kind] of Object.entries(plan.schema)) {
    if (!hasColumn(allowedSchema, column)) {
      throw new FrameQueryError(`Inaccessible column "${column}".`);
    }
    if (allowedSchema[column] !== kind) {
      throw new FrameQueryError(`Column "${column}" does not match its registered type.`);
    }
  }
  const outputLimit = options.outputLimit ?? 100;
  const visiblePlan = enforceOutputLimit({ ...plan, schema: allowedSchema }, outputLimit);
  // Only the host filter may reference columns outside the visible schema.
  const scopedPlan: QueryPlan = {
    version: plan.version,
    schema: dataset.source.schema,
    ops: [
      ...scopeOperations(dataset),
      { type: 'select', columns: Object.keys(allowedSchema) },
      ...visiblePlan.ops,
    ],
  };

  const result: ExecuteResult = await executePlan(scopedPlan, dataset.source, {
    ...options,
    maxRows: outputLimit,
    timeoutMs: options.timeoutMs ?? 30_000,
    memoryLimit: options.memoryLimit ?? '512MB',
    threads: options.threads ?? 2,
  });

  const columns = Object.keys(result.schema);
  const rows = result.rows.map((row) =>
    Object.fromEntries(
      columns.map((column) => [
        column,
        Object.prototype.hasOwnProperty.call(row, column) ? row[column] : null,
      ])
    )
  );
  return {
    schema: result.schema,
    rows: encodeJsonValue(rows) as Record<string, unknown>[],
    normalizedPlan: planToJson(visiblePlan),
  };
}

function registeredSchema(dataset: RegisteredDataset): SchemaMap {
  const allowed = new Set(dataset.allowedColumns);
  const entries = Object.entries(dataset.source.schema);
  if (new Set(entries.map(([column]) => column.toLowerCase())).size !== entries.length) {
    throw new FrameQueryError('Registered source column names must be unique ignoring case.');
  }
  const visible = entries.filter(([column]) => allowed.has(column));
  if (visible.length === 0) throw new FrameQueryError('Dataset has no accessible columns.');
  return Object.fromEntries(visible);
}

function scopeOperations(dataset: RegisteredDataset): PlanOp[] {
  if (!dataset.scope) return [];
  const { column, value } = dataset.scope;
  if (!hasColumn(dataset.source.schema, column)) {
    throw new FrameQueryError(`Scope column "${column}" not in dataset schema.`);
  }
  const literal = literalFromValue(value, dataset.source.schema[column]);
  return [{ type: 'filter', column, op: 'eq', literal }];
}

function enforceOutputLimit(plan: QueryPlan, outputLimit: number): QueryPlan {
  const ops = plan.ops.map((op) => structuredClone(op));
  const last = ops[ops.length - 1];
  if (last?.type === 'limit') {
    last.count = Math.min(last.count, outputLimit);
  } else {
    ops.push({ type: 'limit', count: outputLimit });
  }
  return { version: plan.version, schema: { ...plan.schema }, ops };
}

/** Decode tool rows back to in-process values (bigint restored). */
export function decodeToolRows(rows: Record<string, unknown>[]): Record<string, FrameValue>[] {
  return decodeJsonValue(rows) as Record<string, FrameValue>[];
}
