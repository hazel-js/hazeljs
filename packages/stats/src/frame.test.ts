import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { frame, fromCsv, resetEngine, sum } from '@hazeljs/frame';
import { collectFrameColumns, describeFrame } from './frame';
import { describe as describeStats, pearsonr, ValidationError } from './index';
import type { DescribeResult } from './index';

afterAll(() => resetEngine());

function expectSummary(actual: DescribeResult, expected: DescribeResult): void {
  expect(Object.keys(actual)).toEqual(Object.keys(expected));
  for (const key of Object.keys(expected) as Array<keyof DescribeResult>) {
    if (Number.isFinite(expected[key])) expect(actual[key]).toBeCloseTo(expected[key], 10);
    else expect(actual[key]).toBe(expected[key]);
  }
}

describe('Frame adapters', () => {
  it.each([0, 1, 3, 6])('pushes down the entire descriptive result with ddof=%d', async (ddof) => {
    const values = [12, 2, 2, 8, 15, 5];
    const query = frame(values.map((reading) => ({ reading })));
    const toRows = jest.spyOn(query, 'toRows');
    expectSummary(await describeFrame(query, 'reading', { ddof }), describeStats(values, { ddof }));
    expect(toRows).not.toHaveBeenCalled();
  });

  it('applies filtering and limiting in query order before summarizing', async () => {
    const query = frame([
      { id: 1, x: 10, active: false },
      { id: 2, x: 20, active: true },
      { id: 3, x: 30, active: true },
      { id: 4, x: 40, active: true },
    ]).sortBy('id');
    const before = query.limit(2).filter('active', 'eq', true).select('x');
    const after = query.filter('active', 'eq', true).limit(2).select('x');
    expectSummary(await describeFrame(before, 'x'), describeStats([20]));
    expectSummary(await describeFrame(after, 'x'), describeStats([20, 30]));
  });

  it('can summarize a number aggregation produced by the Frame query', async () => {
    const query = frame([
      { group: 'a', x: 1 },
      { group: 'a', x: 4 },
      { group: 'b', x: 12 },
    ])
      .groupBy('group')
      .aggregate({ total: sum('x') });
    expectSummary(await describeFrame(query, 'total'), describeStats([5, 12]));
  });

  it('handles SQL NULL, NaN, and infinity under each missing-value policy', async () => {
    const values = [4, null, 9, NaN, Infinity, 6];
    const query = frame(values.map((x) => ({ x })));
    expectSummary(await describeFrame(query, 'x'), describeStats([4, 9, 6]));
    expect(await describeFrame(query, 'x', { nanPolicy: 'propagate' })).toEqual(
      describeStats([4, NaN, 9, NaN, Infinity, 6], { nanPolicy: 'propagate' })
    );
    await expect(describeFrame(query, 'x', { nanPolicy: 'raise' })).rejects.toThrow(
      ValidationError
    );
    await expect(describeFrame(query.limit(0), 'x')).rejects.toThrow(
      /at least 1 finite observation/
    );
    const missing = query.filter('x', 'isNull');
    await expect(describeFrame(missing, 'x')).rejects.toThrow(/at least 1 finite observation/);
    expect(await describeFrame(missing, 'x', { nanPolicy: 'propagate' })).toEqual(
      describeStats([NaN], { nanPolicy: 'propagate' })
    );
  });

  it('keeps projected numeric columns aligned for paired statistics', async () => {
    const query = frame([
      { id: 3, a: 3, b: 30 },
      { id: 2, a: 2, b: null },
      { id: 4, a: null, b: 40 },
      { id: 1, a: 1, b: 10 },
      { id: 5, a: 5, b: 50 },
    ]).sortBy('id');
    const { a, b } = await collectFrameColumns(query, ['a', 'b']);
    expect(a).toEqual(Float64Array.of(1, 2, 3, NaN, 5));
    expect(b).toEqual(Float64Array.of(10, NaN, 30, 40, 50));
    expect(pearsonr(a, b).statistic).toBeCloseTo(1);
    expect(await collectFrameColumns(query.limit(0), ['a'])).toEqual({ a: new Float64Array() });
  });

  it('uses the declared number column on CSV and rejects bigint columns', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hazel-stats-frame-'));
    try {
      const path = join(dir, 'measurements.csv');
      writeFileSync(path, 'amount,reading\n9007199254740993,4\n5,10\n');
      const query = fromCsv(path, { schema: { amount: 'bigint', reading: 'number' } });
      expectSummary(await describeFrame(query, 'reading'), describeStats([4, 10]));
      await expect(describeFrame(query, 'amount')).rejects.toThrow(ValidationError);
      await expect(collectFrameColumns(query, ['amount'])).rejects.toThrow(ValidationError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
