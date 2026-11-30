import { frame, sum } from './frame';

describe('HazelFrame sales vertical slice', () => {
  it('filters, groups, sums, sorts, and limits sales rows', async () => {
    const sales = [
      { storeId: 'STH', status: 'completed', currency: 'SEK', amountOre: 4500n },
      { storeId: 'MAL', status: 'completed', currency: 'SEK', amountOre: 2300n },
      { storeId: 'STH', status: 'completed', currency: 'SEK', amountOre: 1500n },
      { storeId: 'MAL', status: 'pending', currency: 'SEK', amountOre: 9000n },
    ];

    const query = frame(sales)
      .filter('status', 'eq', 'completed')
      .filter('currency', 'eq', 'SEK')
      .groupBy('storeId')
      .aggregate({ grossSalesOre: sum('amountOre') })
      .sortBy('grossSalesOre', 'desc')
      .thenBy('storeId', 'asc')
      .limit(5);

    const rows = await query.toRows();
    expect(rows).toEqual([
      { storeId: 'STH', grossSalesOre: 6000n },
      { storeId: 'MAL', grossSalesOre: 2300n },
    ]);
  });

  it('supports branching from one base frame', async () => {
    const sales = [
      { storeId: 'STH', status: 'completed', currency: 'SEK', amountOre: 4500n },
      { storeId: 'MAL', status: 'completed', currency: 'SEK', amountOre: 2300n },
      { storeId: 'STH', status: 'completed', currency: 'SEK', amountOre: 1500n },
      { storeId: 'MAL', status: 'pending', currency: 'SEK', amountOre: 9000n },
    ];
    const base = frame(sales).filter('currency', 'eq', 'SEK');
    const completed = base.filter('status', 'eq', 'completed');
    const pending = base.filter('status', 'eq', 'pending');
    const [a, b] = await Promise.all([completed.toRows(), pending.toRows()]);
    expect(a).toHaveLength(3);
    expect(b).toHaveLength(1);
    expect(b[0].amountOre).toBe(9000n);
  });

  it('limit before filter differs from limit after filter', async () => {
    const rows = [
      { id: 1, ok: true },
      { id: 2, ok: false },
      { id: 3, ok: true },
      { id: 4, ok: true },
    ];
    const before = await frame(rows).limit(2).filter('ok', 'eq', true).toRows();
    const after = await frame(rows).filter('ok', 'eq', true).limit(2).toRows();
    expect(before).toEqual([{ id: 1, ok: true }]);
    expect(after).toEqual([
      { id: 1, ok: true },
      { id: 3, ok: true },
    ]);
  });
});
