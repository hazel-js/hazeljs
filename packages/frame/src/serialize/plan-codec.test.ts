import { PLAN_VERSION, resultSchemaOf } from '../plan';
import { FrameQueryError } from '../schema';
import { deserializePlan, planToJson, serializePlan } from './plan-codec';

const schema = {
  category: 'string',
  quantity: 'number',
  active: 'boolean',
  serial: 'bigint',
  updated: 'timestamp',
} as const;

function planWith(...ops: unknown[]): unknown {
  return { version: PLAN_VERSION, schema, ops };
}

describe('query plan transport', () => {
  it('round-trips typed filters, normalizes dates, and keeps precise bigint values', () => {
    const plan = deserializePlan(
      planWith(
        {
          type: 'filter',
          column: 'category',
          op: 'eq',
          literal: { kind: 'string', value: 'books' },
        },
        { type: 'filter', column: 'quantity', op: 'gt', literal: { kind: 'number', value: 3 } },
        { type: 'filter', column: 'active', op: 'eq', literal: { kind: 'boolean', value: true } },
        {
          type: 'filter',
          column: 'serial',
          op: 'eq',
          literal: { kind: 'bigint', value: 9007199254740993n },
        },
        {
          type: 'filter',
          column: 'updated',
          op: 'gte',
          literal: { kind: 'timestamp', value: '2026-11-30T18:00:00+01:00' },
        },
        { type: 'filter', column: 'category', op: 'isNotNull' },
        { type: 'limit', count: 10 },
        { type: 'slice', edge: 'tail', count: -2 }
      )
    );

    expect(plan.ops[3]).toMatchObject({ literal: { kind: 'bigint', value: '9007199254740993' } });
    expect(plan.ops[4]).toMatchObject({
      literal: { kind: 'timestamp', value: '2026-11-30T17:00:00.000Z' },
    });
    expect(deserializePlan(serializePlan(plan))).toEqual(plan);
    expect(deserializePlan(planToJson(plan))).toEqual(plan);
  });

  it('resolves sort columns and the output schema after grouping and projection', () => {
    const plan = deserializePlan(
      planWith(
        { type: 'groupBy', columns: ['category'] },
        {
          type: 'aggregate',
          aggregations: {
            rows: { fn: 'count' },
            knownQuantities: { fn: 'count', column: 'quantity' },
            total: { fn: 'sum', column: 'quantity' },
          },
        },
        {
          type: 'sort',
          sorts: [
            { column: 'total', direction: 'desc' },
            { column: 'category', direction: 'asc' },
          ],
        },
        { type: 'select', columns: ['category', 'rows', 'knownQuantities', 'total'] }
      )
    );

    expect(resultSchemaOf(plan)).toEqual({
      category: 'string',
      rows: 'bigint',
      knownQuantities: 'bigint',
      total: 'number',
    });
    expect(deserializePlan(serializePlan(plan))).toEqual(plan);
  });

  it.each([
    { input: null, message: 'expected object' },
    { input: { version: 2, schema, ops: [] }, message: 'Unsupported plan version' },
    { input: { version: PLAN_VERSION, ops: [] }, message: 'missing schema' },
    { input: { version: PLAN_VERSION, schema }, message: 'missing ops' },
    {
      input: { version: PLAN_VERSION, schema: { quantity: 'decimal' }, ops: [] },
      message: 'Invalid column kind',
    },
  ])('rejects an envelope with $message', ({ input, message }) => {
    expect(() => deserializePlan(input)).toThrow(FrameQueryError);
    expect(() => deserializePlan(input)).toThrow(message);
  });

  it.each([
    { op: null, message: 'Invalid op' },
    { op: { type: 'unknown' }, message: 'Unknown operation' },
    { op: { type: 'select', columns: [3] }, message: 'Invalid select columns' },
    { op: { type: 'select', columns: ['missing'] }, message: 'Unknown column "missing" in select' },
    { op: { type: 'groupBy' }, message: 'Invalid groupBy' },
    {
      op: { type: 'groupBy', columns: ['missing'] },
      message: 'Unknown column "missing" in groupBy',
    },
    { op: { type: 'sort' }, message: 'Invalid sort at op' },
    { op: { type: 'sort', sorts: [null] }, message: 'Invalid sort entry' },
    {
      op: { type: 'sort', sorts: [{ column: 'quantity', direction: 'up' }] },
      message: 'Invalid sort entry',
    },
    { op: { type: 'limit', count: -1 }, message: 'Invalid limit' },
    { op: { type: 'slice', edge: 'middle', count: 1 }, message: 'Invalid slice edge' },
    { op: { type: 'slice', edge: 'head', count: 2.5 }, message: 'safe integer' },
    { op: { type: 'aggregate' }, message: 'Invalid aggregate at op' },
    {
      op: { type: 'aggregate', aggregations: { total: null } },
      message: 'Invalid aggregate expression',
    },
    {
      op: { type: 'aggregate', aggregations: { total: { fn: 'count', column: 3 } } },
      message: 'Invalid count column',
    },
    {
      op: { type: 'aggregate', aggregations: { total: { fn: 'count', column: 'missing' } } },
      message: 'Unknown column "missing" in count',
    },
    {
      op: { type: 'aggregate', aggregations: { total: { fn: 'sum' } } },
      message: 'sum() requires a column',
    },
    {
      op: { type: 'aggregate', aggregations: { total: { fn: 'sum', column: 'category' } } },
      message: 'requires a numeric column',
    },
    {
      op: { type: 'aggregate', aggregations: { total: { fn: 'average', column: 'quantity' } } },
      message: 'Unknown aggregate function',
    },
    { op: { type: 'filter', column: 'quantity' }, message: 'Invalid filter at op' },
    { op: { type: 'filter', column: 'quantity', op: 'exists' }, message: 'Unknown filter op' },
    { op: { type: 'filter', column: 'quantity', op: 'eq' }, message: 'requires a literal' },
    {
      op: { type: 'filter', column: 'quantity', op: 'eq', literal: {} },
      message: 'Invalid literal',
    },
  ])('rejects an operation with $message', ({ op, message }) => {
    expect(() => deserializePlan(planWith(op))).toThrow(message);
  });

  it.each([
    { column: 'category', kind: 'string', value: 3 },
    { column: 'quantity', kind: 'number', value: Infinity },
    { column: 'active', kind: 'boolean', value: 'true' },
    { column: 'serial', kind: 'bigint', value: '2.5' },
    { column: 'updated', kind: 'timestamp', value: 'tomorrow' },
  ])('rejects an invalid $kind literal', ({ column, kind, value }) => {
    const op = { type: 'filter', column, op: 'eq', literal: { kind, value } };
    expect(() => deserializePlan(planWith(op))).toThrow('Invalid ' + kind + ' literal');
  });

  it('rejects references to columns removed by an earlier projection', () => {
    const input = planWith(
      { type: 'select', columns: ['category'] },
      { type: 'sort', sorts: [{ column: 'quantity', direction: 'asc' }] }
    );
    expect(() => deserializePlan(input)).toThrow('Unknown column "quantity" in sort');
  });
});
