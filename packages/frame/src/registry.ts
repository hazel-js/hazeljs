/**
 * Host-side dataset registry for agent tools.
 * Merchant/tenant scope is applied by the host before plan execution.
 */

import { encodeJsonValue, decodeJsonValue } from './serialize/bigint-json';
import { executePlan, type ExecuteOptions, type ExecuteResult } from './engine/duckdb-engine';
import { literalFromValue, type QueryPlan, type SourceBinding } from './plan';
import type { FrameValue, SchemaMap } from './schema';
import { FrameQueryError } from './schema';
import { deserializePlan, planToJson } from './serialize/plan-codec';

export type RegisteredDataset = {
  id: string;
  source: SourceBinding;
  /** Columns the caller may reference (after tenant projection). */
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
  assertPlanColumnsAllowed(plan, dataset);

  const scopedPlan = applyScope(plan, dataset);
  const outputLimit = options.outputLimit ?? 100;
  const limitedPlan = enforceOutputLimit(scopedPlan, outputLimit);

  const result: ExecuteResult = await executePlan(limitedPlan, dataset.source, {
    ...options,
    maxRows: outputLimit,
    timeoutMs: options.timeoutMs ?? 30_000,
    memoryLimit: options.memoryLimit ?? '512MB',
    threads: options.threads ?? 2,
  });

  return {
    schema: result.schema,
    rows: encodeJsonValue(result.rows) as Record<string, unknown>[],
    normalizedPlan: planToJson(limitedPlan),
  };
}

function assertPlanColumnsAllowed(plan: QueryPlan, dataset: RegisteredDataset): void {
  const allowed = new Set(dataset.allowedColumns);

  for (const col of Object.keys(plan.schema)) {
    if (!allowed.has(col)) {
      throw new FrameQueryError(`Inaccessible column "${col}".`);
    }
  }

  for (const op of plan.ops) {
    if (op.type === 'select' || op.type === 'groupBy') {
      for (const c of op.columns) {
        if (!allowed.has(c)) throw new FrameQueryError(`Inaccessible column "${c}".`);
      }
    }
    if (op.type === 'filter') {
      if (!allowed.has(op.column)) {
        throw new FrameQueryError(`Inaccessible column "${op.column}".`);
      }
    }
    if (op.type === 'aggregate') {
      for (const expr of Object.values(op.aggregations)) {
        if (expr.fn === 'sum' && !allowed.has(expr.column)) {
          throw new FrameQueryError(`Inaccessible column "${expr.column}".`);
        }
        if (expr.fn === 'count' && expr.column && !allowed.has(expr.column)) {
          throw new FrameQueryError(`Inaccessible column "${expr.column}".`);
        }
      }
    }
    // sort columns may be aggregate aliases — only enforce when present in source schema
    if (op.type === 'sort') {
      for (const s of op.sorts) {
        if (s.column in dataset.source.schema && !allowed.has(s.column)) {
          throw new FrameQueryError(`Inaccessible column "${s.column}".`);
        }
      }
    }
  }
}

function applyScope(plan: QueryPlan, dataset: RegisteredDataset): QueryPlan {
  if (!dataset.scope) {
    return {
      version: plan.version,
      schema: { ...dataset.source.schema },
      ops: [...plan.ops],
    };
  }
  const { column, value } = dataset.scope;
  if (!(column in dataset.source.schema)) {
    throw new FrameQueryError(`Scope column "${column}" not in dataset schema.`);
  }
  const kind = dataset.source.schema[column];
  const literal = literalFromValue(value as never, kind);
  return {
    version: plan.version,
    schema: { ...dataset.source.schema },
    ops: [{ type: 'filter', column, op: 'eq', literal }, ...plan.ops],
  };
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
