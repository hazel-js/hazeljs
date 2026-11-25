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
});
