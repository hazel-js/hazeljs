/**
 * @hazeljs/frame — typed DataFrame library for HazelJS and Node.js.
 */

export { frame, fromCsv, fromParquet, FrameQuery, FrameQueryGrouped, sum, count } from './frame';
export type { ColumnKind, ColumnDef, FrameSchema, FrameValue, SchemaMap, RowOf } from './schema';
export type { NumberColumnNames } from './schema';
export type { NumericColumnSummary } from './compile/numeric-summary';
export { FrameSchemaError, FrameQueryError, inferSchemaFromRows, schemaFromDefs } from './schema';
export type {
  QueryPlan,
  PlanOp,
  SourceBinding,
  FilterOp,
  CompareOp,
  SortDirection,
  AggregateExpr,
  TypedLiteral,
} from './plan';
export { PLAN_VERSION, resultSchemaOf, clonePlan } from './plan';
export { executePlan, explainPlan, resetEngine, ingestRecordsOnly } from './engine/duckdb-engine';
export type { ExecuteOptions, ExecuteResult } from './engine/duckdb-engine';
export { DatasetRegistry, runRegisteredQuery, decodeToolRows } from './registry';
export type {
  RegisteredDataset,
  QueryToolRequest,
  QueryToolResponse,
  RunRegisteredOptions,
} from './registry';
export {
  encodeBigInt,
  decodeBigInt,
  encodeJsonValue,
  decodeJsonValue,
  stringifyWithBigInt,
  parseWithBigInt,
  BIGINT_JSON_KEY,
} from './serialize/bigint-json';
export { serializePlan, deserializePlan, planToJson } from './serialize/plan-codec';
export { previousStockholmWeek, stockholmLocalToUtc } from './time/stockholm-week';
export type { UtcInterval } from './time/stockholm-week';
export { compilePlan, quoteIdent } from './compile/duckdb-sql';
