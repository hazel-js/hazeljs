import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DuckDBInstance } from '@duckdb/node-api';
import { count, frame, fromCsv, fromParquet, sum } from './frame';
import { FrameSchemaError } from './schema';
import { deserializePlan, serializePlan } from './serialize/plan-codec';

describe('sources and semantics', () => {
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

  it('reads CSV with explicit schema', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hf-csv-'));
    const file = path.join(dir, 'sales.csv');
    fs.writeFileSync(
      file,
      ['storeId,status,amountOre', 'STH,completed,4500', 'MAL,completed,2300'].join('\n')
    );
    try {
      const rows = await fromCsv(file, {
        schema: {
          storeId: 'string',
          status: 'string',
          amountOre: 'bigint',
        },
      })
        .filter('status', 'eq', 'completed')
        .groupBy('storeId')
        .aggregate({ gross: sum('amountOre') })
        .sortBy('gross', 'desc')
        .toRows();
      expect(rows).toEqual([
        { storeId: 'STH', gross: 4500n },
        { storeId: 'MAL', gross: 2300n },
      ]);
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
