import { frame, sum } from './frame';
import { DatasetRegistry, decodeToolRows, runRegisteredQuery } from './registry';
import { FrameQueryError } from './schema';

describe('DatasetRegistry agent path', () => {
  const sales = [
    { merchantId: 'M1', storeId: 'STH', status: 'completed', currency: 'SEK', amountOre: 4500n },
    { merchantId: 'M1', storeId: 'MAL', status: 'completed', currency: 'SEK', amountOre: 2300n },
    { merchantId: 'M2', storeId: 'GOT', status: 'completed', currency: 'SEK', amountOre: 99999n },
  ];

  it('applies merchant scope and returns encoded bigints', async () => {
    const registry = new DatasetRegistry();
    const source = frame(sales)._source;
    registry.register({
      id: 'sales',
      source,
      allowedColumns: ['merchantId', 'storeId', 'status', 'currency', 'amountOre'],
      scope: { column: 'merchantId', value: 'M1' },
    });

    const plan = frame(sales)
      .filter('status', 'eq', 'completed')
      .filter('currency', 'eq', 'SEK')
      .groupBy('storeId')
      .aggregate({ grossSalesOre: sum('amountOre') })
      .sortBy('grossSalesOre', 'desc')
      .thenBy('storeId', 'asc')
      .limit(5)
      .toPlan();

    // Strip merchant from agent-visible plan schema? Plan still has full source schema from frame()
    const result = await runRegisteredQuery(registry, { datasetId: 'sales', plan });
    const rows = decodeToolRows(result.rows);
    expect(rows.map((r) => r.storeId)).toEqual(['STH', 'MAL']);
    expect(rows.find((r) => r.storeId === 'GOT')).toBeUndefined();
  });

  it('rejects unknown datasets and inaccessible columns', async () => {
    const registry = new DatasetRegistry();
    await expect(
      runRegisteredQuery(registry, {
        datasetId: 'missing',
        plan: { version: 1, schema: {}, ops: [] },
      })
    ).rejects.toBeInstanceOf(FrameQueryError);

    registry.register({
      id: 'sales',
      source: frame(sales)._source,
      allowedColumns: ['storeId', 'amountOre'],
    });
    const plan = frame(sales).filter('status', 'eq', 'completed').toPlan();
    await expect(runRegisteredQuery(registry, { datasetId: 'sales', plan })).rejects.toThrow(
      /Inaccessible column/
    );
  });

  it('returns only the registered projection and keeps host scoping out of the response', async () => {
    const registry = new DatasetRegistry();
    registry.register({
      id: 'sales',
      source: frame(sales)._source,
      allowedColumns: ['storeId', 'amountOre'],
      scope: { column: 'merchantId', value: 'M1' },
    });
    const plan = {
      version: 1,
      schema: { storeId: 'string', amountOre: 'bigint' },
      ops: [{ type: 'sort', sorts: [{ column: 'storeId', direction: 'asc' }] }],
    };
    const result = await runRegisteredQuery(registry, { datasetId: 'sales', plan });
    expect(result.schema).toEqual({ storeId: 'string', amountOre: 'bigint' });
    expect(decodeToolRows(result.rows)).toEqual([
      { storeId: 'MAL', amountOre: 2300n },
      { storeId: 'STH', amountOre: 4500n },
    ]);
    expect(result.normalizedPlan).toEqual({
      ...plan,
      ops: [...plan.ops, { type: 'limit', count: 100 }],
    });
  });

  it('returns derived aliases from a registered projection', async () => {
    const registry = new DatasetRegistry();
    registry.register({
      id: 'sales',
      source: frame(sales)._source,
      allowedColumns: ['storeId', 'amountOre'],
      scope: { column: 'merchantId', value: 'M1' },
    });
    const plan = frame(sales.map(({ storeId, amountOre }) => ({ storeId, amountOre })))
      .groupBy('storeId')
      .aggregate({ total: sum('amountOre') })
      .filter('total', 'gt', 3000n)
      .select('total')
      .serialize();
    const result = await runRegisteredQuery(registry, { datasetId: 'sales', plan });
    expect(result.schema).toEqual({ total: 'bigint' });
    expect(decodeToolRows(result.rows)).toEqual([{ total: 4500n }]);
  });

  it('rejects a caller schema whose type differs from the registered source', async () => {
    const registry = new DatasetRegistry();
    registry.register({ id: 'sales', source: frame(sales)._source, allowedColumns: ['amountOre'] });
    await expect(
      runRegisteredQuery(registry, {
        datasetId: 'sales',
        plan: { version: 1, schema: { amountOre: 'number' }, ops: [] },
      })
    ).rejects.toThrow(/does not match its registered type/);
  });
});
