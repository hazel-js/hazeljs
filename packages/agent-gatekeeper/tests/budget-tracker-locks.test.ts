import { BudgetTracker } from '../src/budget/tracker';

describe('BudgetTracker lock bookkeeping', () => {
  const locks = (tracker: BudgetTracker): Map<string, Promise<void>> =>
    (tracker as unknown as { locks: Map<string, Promise<void>> }).locks;

  it('drops the lock entry of a key once its last call has finished', async () => {
    const tracker = new BudgetTracker();
    await tracker.checkRateLimit({ scope: 'rate', policyId: 'p1' }, 5, 60_000, Date.now());
    await tracker.checkCostBudget({ scope: 'cost', policyId: 'p1' }, 1, 5, 60_000, Date.now());
    await tracker.checkInvocationBudget('run-1', 'p1', 5);
    expect(locks(tracker).size).toBe(0);
  });

  it('does not accumulate lock entries across many runs', async () => {
    const tracker = new BudgetTracker();
    for (let i = 0; i < 50; i++) {
      await tracker.checkInvocationBudget(`run-${i}`, 'p1', 5);
    }
    expect(locks(tracker).size).toBe(0);
  });

  it('keeps serialising concurrent calls on one key and still cleans up afterwards', async () => {
    const tracker = new BudgetTracker();
    const key = { scope: 'rate', policyId: 'p1' };
    const now = Date.now();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => tracker.checkRateLimit(key, 5, 60_000, now))
    );
    expect(results.filter((r) => !r.allowed)).toHaveLength(1);
    expect(locks(tracker).size).toBe(0);
  });
});
