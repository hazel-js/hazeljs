/**
 * Frame-owned column schema types.
 *
 * Supported column kinds in v1:
 * - string, number, boolean, bigint, timestamp
 *
 * Nullability is expressed with `| null` on the TypeScript value type.
 * Money should use bigint minor units (e.g. öre). Number inputs that
 * exceed Number.MAX_SAFE_INTEGER lose precision — prefer bigint for money.
 */

export type ColumnKind = 'string' | 'number' | 'boolean' | 'bigint' | 'timestamp';

export type FrameValue = string | number | boolean | bigint | Date | null;

export type ColumnDef = {
  name: string;
  kind: ColumnKind;
  nullable?: boolean;
};

export type FrameSchema = ReadonlyArray<ColumnDef>;

export type SchemaMap = Record<string, ColumnKind>;

export function hasColumn(schema: SchemaMap, name: string): boolean {
  return Object.prototype.hasOwnProperty.call(schema, name);
}

export type RowOf<S extends SchemaMap> = {
  [K in keyof S]: ValueForKind<S[K]> | null;
};

export type ValueForKind<K extends ColumnKind> = K extends 'string'
  ? string
  : K extends 'number'
    ? number
    : K extends 'boolean'
      ? boolean
      : K extends 'bigint'
        ? bigint
        : K extends 'timestamp'
          ? Date
          : never;

export type NumericKinds = 'number' | 'bigint';

/** Columns declared as number. Untyped sources are validated against their schema at runtime. */
export type NumberColumnNames<S extends SchemaMap> = string extends keyof S
  ? string
  : { [K in keyof S]-?: S[K] extends 'number' ? K : never }[keyof S] & string;

export type ComparableKinds = ColumnKind;

export type PickSchema<S extends SchemaMap, Keys extends keyof S> = {
  [K in Keys]: S[K];
};

export type AggregateSchema<Keys extends string, Aggs extends Record<string, ColumnKind>> = {
  [K in Keys]: 'string' | 'number' | 'boolean' | 'bigint' | 'timestamp';
} & Aggs;

export function schemaFromDefs(defs: FrameSchema): SchemaMap {
  const out: SchemaMap = {};
  for (const d of defs) {
    out[d.name] = d.kind;
  }
  return out;
}

export function inferSchemaFromRows(rows: Record<string, unknown>[]): SchemaMap {
  if (rows.length === 0) {
    throw new FrameSchemaError(
      'Cannot infer schema from an empty record array; pass an explicit schema.'
    );
  }

  const keys = new Set<string>();
  for (const row of rows) {
    for (const k of Object.keys(row)) keys.add(k);
  }

  const schema: SchemaMap = {};
  let allNullColumns = 0;

  for (const key of keys) {
    let kind: ColumnKind | undefined;
    let sawNonNull = false;
    for (const row of rows) {
      const v = row[key];
      if (v === null || v === undefined) continue;
      sawNonNull = true;
      const inferred = inferKind(v);
      if (!kind) kind = inferred;
      else if (kind !== inferred) {
        throw new FrameSchemaError(
          `Column "${key}" has incompatible types (${kind} vs ${inferred}).`
        );
      }
    }
    if (!sawNonNull) {
      allNullColumns += 1;
      throw new FrameSchemaError(
        `Column "${key}" is all-null; pass an explicit schema for empty/all-null columns.`
      );
    }
    schema[key] = kind!;
  }

  if (allNullColumns === keys.size) {
    throw new FrameSchemaError(
      'Cannot infer schema from an all-null record array; pass an explicit schema.'
    );
  }

  return schema;
}

function inferKind(v: unknown): ColumnKind {
  if (typeof v === 'string') return 'string';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'boolean';
  if (typeof v === 'bigint') return 'bigint';
  if (v instanceof Date) return 'timestamp';
  throw new FrameSchemaError(`Unsupported value type: ${typeof v}`);
}

export function assertSchemaCompatible(
  expected: SchemaMap,
  actual: SchemaMap,
  context: string
): void {
  for (const [name, kind] of Object.entries(expected)) {
    if (!(name in actual)) {
      throw new FrameSchemaError(`${context}: missing column "${name}".`);
    }
    if (actual[name] !== kind) {
      throw new FrameSchemaError(
        `${context}: column "${name}" expected ${kind} but found ${actual[name]}.`
      );
    }
  }
}

export function duckTypeForKind(kind: ColumnKind): string {
  switch (kind) {
    case 'string':
      return 'VARCHAR';
    case 'number':
      return 'DOUBLE';
    case 'boolean':
      return 'BOOLEAN';
    case 'bigint':
      return 'BIGINT';
    case 'timestamp':
      return 'TIMESTAMP';
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}

export class FrameSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FrameSchemaError';
  }
}

export class FrameQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FrameQueryError';
  }
}
