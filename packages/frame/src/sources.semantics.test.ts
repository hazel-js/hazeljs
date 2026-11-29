import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DuckDBInstance } from '@duckdb/node-api';
import { count, frame, FrameQuery, fromCsv, fromParquet, sum } from './frame';
import { DatasetRegistry, runRegisteredQuery } from './registry';
import { FrameSchemaError } from './schema';
import { deserializePlan, serializePlan } from './serialize/plan-codec';

describe('sources and semantics', () => {
  it('takes the first and last five records by default and accepts signed counts', async () => {
    const rows = [3, 5, 2, 8, 4, 1, 7].map((id) => ({ id }));
    const query = frame(rows);
    await expect(query.head().toRows()).resolves.toEqual(rows.slice(0, 5));
    await expect(query.tail().toRows()).resolves.toEqual(rows.slice(-5));
    await expect(query.head(-2).toRows()).resolves.toEqual(rows.slice(0, -2));
    await expect(query.tail(-2).toRows()).resolves.toEqual(rows.slice(2));
    await expect(query.head(0).toRows()).resolves.toEqual([]);
    await expect(query.tail(0).toRows()).resolves.toEqual([]);
    await expect(query.head(10).toRows()).resolves.toEqual(rows);
    await expect(query.tail(10).toRows()).resolves.toEqual(rows);
    await expect(query.head(-10).toRows()).resolves.toEqual([]);
    await expect(query.tail(-10).toRows()).resolves.toEqual([]);
    await expect(frame([], { id: 'number' }).tail().toRows()).resolves.toEqual([]);
  });

  it('preserves sorted row order across projection, a slice round trip, and later filters', async () => {
    const query = frame([
      { id: 4, rank: 2 },
      { id: 3, rank: 1 },
      { id: 1, rank: null },
      { id: 2, rank: 2 },
    ])
      .sortBy('rank', 'desc')
      .thenBy('id')
      .select('id')
      .head(3)
      .tail(2);
    const restored = deserializePlan(query.serialize());
    expect(restored).toEqual(query.toPlan());
    await expect(FrameQuery.fromPlanAndSource(restored, query._source).toRows()).resolves.toEqual([
      { id: 4 },
      { id: 3 },
    ]);
    await expect(query.filter('id', 'lt', 4).toRows()).resolves.toEqual([{ id: 3 }]);
    await expect(query.tail(1).toRows()).resolves.toEqual([{ id: 3 }]);
    await expect(query.summarizeNumericColumn('id')).resolves.toMatchObject({
      count: 2n,
      mean: 3.5,
    });
  });

  it('rejects invalid slice arguments in builders and serialized plans', () => {
    const query = frame([{ id: 1 }]);
    for (const count of [NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => query.head(count)).toThrow(/safe integer/);
      expect(() => query.tail(count)).toThrow(/safe integer/);
    }
    expect(() =>
      deserializePlan({ ...query.toPlan(), ops: [{ type: 'slice', edge: 'tail', count: '1' }] })
    ).toThrow(/safe integer/);
    expect(() =>
      deserializePlan({ ...query.toPlan(), ops: [{ type: 'slice', edge: 'middle', count: 1 }] })
    ).toThrow(/Invalid slice edge/);
  });

  it('requires explicit schema for empty records', () => {
    expect(() => frame([])).toThrow(FrameSchemaError);
    const q = frame([], {
      id: 'number',
      amountOre: 'bigint',
    });
    expect(q.currentSchema()).toEqual({ id: 'number', amountOre: 'bigint' });
  });

  it('returns null for all-null sum and counts null measures', async () => {
    const rows = [
      { storeId: 'A', amountOre: null as bigint | null },
      { storeId: 'A', amountOre: null as bigint | null },
      { storeId: 'B', amountOre: 100n },
    ];
    const schema = { storeId: 'string' as const, amountOre: 'bigint' as const };
    const result = await frame(rows, schema)
      .groupBy('storeId')
      .aggregate({ gross: sum('amountOre'), n: count() })
      .sortBy('storeId', 'asc')
      .toRows();

    expect(result).toEqual([
      { storeId: 'A', gross: null, n: 2n },
      { storeId: 'B', gross: 100n, n: 1n },
    ]);
  });

  it('supports isNull / isNotNull filters', async () => {
    const rows = [
      { id: 1, note: null as string | null },
      { id: 2, note: 'x' },
    ];
    const schema = { id: 'number' as const, note: 'string' as const };
    const nulls = await frame(rows, schema).filter('note', 'isNull').toRows();
    const notNulls = await frame(rows, schema).filter('note', 'isNotNull').toRows();
    expect(nulls).toEqual([{ id: 1, note: null }]);
    expect(notNulls).toEqual([{ id: 2, note: 'x' }]);
  });

  it('summarizes finite values and preserves the total row count', async () => {
    const query = frame([1, 3, NaN, null, Infinity].map((value) => ({ value })));
    expect(await query.summarizeNumericColumn('value')).toEqual({
      rowCount: 5n,
      count: 2n,
      mean: 2,
      min: 1,
      max: 3,
      q1: 1.5,
      median: 2,
      q3: 2.5,
      mad: 1,
      sumSquares: 2,
      m3: 0,
      m4: 1,
    });
    const empty = await query.limit(0).summarizeNumericColumn('value');
    expect(empty).toMatchObject({ rowCount: 0n, count: 0n, mean: null, median: null });
  });

  it('reads CSV with explicit schema', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-csv-'));
    const file = path.join(dir, 'sales.csv');
    fs.writeFileSync(
      file,
      ['storeId,status,amountOre', 'STH,completed,4500', 'MAL,completed,2300'].join('\n')
    );
    try {
      const query = fromCsv(file, {
        schema: {
          storeId: 'string',
          status: 'string',
          amountOre: 'bigint',
        },
      })
        .filter('status', 'eq', 'completed')
        .groupBy('storeId')
        .aggregate({ gross: sum('amountOre') })
        .sortBy('gross', 'desc');
      const rows = await query.toRows();
      expect(rows).toEqual([
        { storeId: 'STH', gross: 4500n },
        { storeId: 'MAL', gross: 2300n },
      ]);
      await expect(query.tail(1).toRows()).resolves.toEqual([{ storeId: 'MAL', gross: 2300n }]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects CSV without schema', () => {
    expect(() => fromCsv('/tmp/x.csv', { schema: undefined as never })).toThrow();
  });

  it('reads Parquet and preserves bigint money', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-pq-'));
    const file = path.join(dir, 'sales.parquet');
    const instance = await DuckDBInstance.create(':memory:');
    const conn = await instance.connect();
    try {
      await conn.run(
        `COPY (SELECT 'STH'::VARCHAR AS storeId, 4500::BIGINT AS amountOre UNION ALL SELECT 'MAL', 2300) TO '${file.replace(/'/g, "''")}' (FORMAT PARQUET)`
      );
      const rows = await fromParquet(file, {
        schema: { storeId: 'string', amountOre: 'bigint' },
      })
        .groupBy('storeId')
        .aggregate({ gross: sum('amountOre') })
        .sortBy('gross', 'desc')
        .toRows();
      expect(rows).toEqual([
        { storeId: 'STH', gross: 4500n },
        { storeId: 'MAL', gross: 2300n },
      ]);
      const registered = fromParquet(file, { schema: { storeId: 'string' } });
      const registry = new DatasetRegistry();
      registry.register({
        id: 'stores',
        source: registered._source,
        allowedColumns: ['storeId'],
      });
      const projected = await runRegisteredQuery(registry, {
        datasetId: 'stores',
        plan: registered.sortBy('storeId').toPlan(),
      });
      expect(projected.schema).toEqual({ storeId: 'string' });
      expect(projected.rows).toEqual([{ storeId: 'MAL' }, { storeId: 'STH' }]);
      const tail = await runRegisteredQuery(
        registry,
        { datasetId: 'stores', plan: registered.sortBy('storeId').tail(2).serialize() },
        { outputLimit: 1 }
      );
      expect(tail.rows).toEqual([{ storeId: 'MAL' }]);
      expect(tail.normalizedPlan).toMatchObject({
        ops: [
          { type: 'sort' },
          { type: 'slice', edge: 'tail', count: 2 },
          { type: 'limit', count: 1 },
        ],
      });
    } finally {
      conn.closeSync();
      instance.closeSync();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('serializes and deserializes plans with bigint literals', () => {
    const q = frame([{ amountOre: 1n, status: 'completed' }])
      .filter('amountOre', 'gt', 9007199254740993n)
      .filter('status', 'eq', 'completed');
    const text = serializePlan(q.toPlan());
    const back = deserializePlan(text);
    expect(back.ops[0]).toMatchObject({
      type: 'filter',
      column: 'amountOre',
      op: 'gt',
      literal: { kind: 'bigint', value: '9007199254740993' },
    });
  });

  it('explains filters with bound bigint and string literals', async () => {
    const query = frame([
      { status: 'in progress', amount: 9007199254740994n },
      { status: 'closed', amount: 5n },
    ])
      .filter('amount', 'gt', 9007199254740993n)
      .filter('status', 'eq', 'in progress');
    await expect(query.explain()).resolves.toContain('physical_plan');
    await expect(query.toRows()).resolves.toEqual([
      { status: 'in progress', amount: 9007199254740994n },
    ]);
  });

  it('round-trips aliases used in filters, sorts, projections, and subsequent aggregations', async () => {
    const query = frame([
      { team: 'A', score: 3n },
      { team: 'A', score: 4n },
      { team: 'B', score: 2n },
    ])
      .groupBy('team')
      .aggregate({ total: sum('score') })
      .filter('total', 'gt', 3n)
      .sortBy('total')
      .select('total')
      .groupBy()
      .aggregate({ overall: sum('total') });
    const restored = deserializePlan(query.serialize());
    expect(restored).toEqual(query.toPlan());
    await expect(FrameQuery.fromPlanAndSource(restored, query._source).toRows()).resolves.toEqual([
      { overall: 7n },
    ]);
  });

  it('rejects references to columns removed by a projection', () => {
    expect(() =>
      deserializePlan({
        version: 1,
        schema: { left: 'number', right: 'number' },
        ops: [
          { type: 'select', columns: ['left'] },
          { type: 'sort', sorts: [{ column: 'right', direction: 'asc' }] },
        ],
      })
    ).toThrow(/Unknown column "right"/);
  });

  it('rejects unknown operations and SQL smuggling identifiers', () => {
    expect(() =>
      deserializePlan({
        version: 1,
        schema: { a: 'string' },
        ops: [{ type: 'drop_table' }],
      })
    ).toThrow(/Unknown operation/);
  });

  it('isolates overlapping queries', async () => {
    const data = Array.from({ length: 50 }, (_, i) => ({
      storeId: i % 2 === 0 ? 'A' : 'B',
      amountOre: BigInt(i),
    }));
    const base = frame(data);
    const [left, right] = await Promise.all([
      base
        .filter('storeId', 'eq', 'A')
        .groupBy('storeId')
        .aggregate({ s: sum('amountOre') })
        .toRows(),
      base
        .filter('storeId', 'eq', 'B')
        .groupBy('storeId')
        .aggregate({ s: sum('amountOre') })
        .toRows(),
    ]);
    expect(left[0].storeId).toBe('A');
    expect(right[0].storeId).toBe('B');
    expect(left[0].s).not.toBe(right[0].s);
  });
});
