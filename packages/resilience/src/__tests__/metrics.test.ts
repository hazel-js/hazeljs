import { MetricsCollector, MetricsRegistry } from '../metrics/metrics-collector';

describe('MetricsCollector', () => {
  let collector: MetricsCollector;

  beforeEach(() => {
    collector = new MetricsCollector(60_000);
  });

  it('should start with empty metrics', () => {
    const snapshot = collector.getSnapshot();
    expect(snapshot.totalCalls).toBe(0);
    expect(snapshot.failureRate).toBe(0);
  });

  it('should record successes', () => {
    collector.recordSuccess(100);
    collector.recordSuccess(200);

    const snapshot = collector.getSnapshot();
    expect(snapshot.totalCalls).toBe(2);
    expect(snapshot.successCalls).toBe(2);
    expect(snapshot.failureCalls).toBe(0);
    expect(snapshot.failureRate).toBe(0);
    expect(snapshot.averageResponseTime).toBe(150);
  });

  it('should record failures', () => {
    collector.recordSuccess(100);
    collector.recordFailure(200, 'error');

    const snapshot = collector.getSnapshot();
    expect(snapshot.totalCalls).toBe(2);
    expect(snapshot.successCalls).toBe(1);
    expect(snapshot.failureCalls).toBe(1);
    expect(snapshot.failureRate).toBe(50);
  });

  it('should calculate percentiles', () => {
    // Record various durations
    for (let i = 1; i <= 100; i++) {
      collector.recordSuccess(i);
    }

    const snapshot = collector.getSnapshot();
    expect(snapshot.p50ResponseTime).toBeGreaterThanOrEqual(49);
    expect(snapshot.p50ResponseTime).toBeLessThanOrEqual(51);
    expect(snapshot.p99ResponseTime).toBeGreaterThanOrEqual(98);
    expect(snapshot.minResponseTime).toBe(1);
    expect(snapshot.maxResponseTime).toBe(100);
  });

  it('should evict entries outside the window', async () => {
    const shortWindow = new MetricsCollector(100); // 100ms window
    shortWindow.recordSuccess(50);

    expect(shortWindow.getCallCount()).toBe(1);

    // Wait for entries to expire
    await new Promise((resolve) => setTimeout(resolve, 150));

    expect(shortWindow.getCallCount()).toBe(0);
  });

  it('should reset metrics', () => {
    collector.recordSuccess(100);
    collector.recordFailure(200);
    collector.reset();

    expect(collector.getCallCount()).toBe(0);
    expect(collector.getFailureRate()).toBe(0);
    expect(collector.getSnapshot().lastSuccessTime).toBeUndefined();
    expect(collector.getSnapshot().lastFailureTime).toBeUndefined();
  });

  it('should return undefined timestamps for empty metrics', () => {
    const snapshot = collector.getSnapshot();
    expect(snapshot.lastCallTime).toBeUndefined();
    expect(snapshot.lastSuccessTime).toBeUndefined();
    expect(snapshot.lastFailureTime).toBeUndefined();
  });

  it('should track independent lastSuccessTime and lastFailureTime', () => {
    let now = 1000;
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      collector.recordSuccess(10);

      now = 2000;
      collector.recordFailure(20, 'err');

      const afterFailure = collector.getSnapshot();
      expect(afterFailure.lastSuccessTime).toBe(1000);
      expect(afterFailure.lastFailureTime).toBe(2000);
      expect(afterFailure.lastCallTime).toBe(2000);

      now = 3000;
      collector.recordSuccess(30);

      const afterSuccess = collector.getSnapshot();
      expect(afterSuccess.lastSuccessTime).toBe(3000);
      expect(afterSuccess.lastFailureTime).toBe(2000);
      expect(afterSuccess.lastCallTime).toBe(3000);
    } finally {
      spy.mockRestore();
    }
  });

  it('should clear outcome timestamps when entries expire from the window', () => {
    let now = 1000;
    const spy = jest.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      const shortWindow = new MetricsCollector(1000);
      shortWindow.recordSuccess(10);

      now = 1500;
      shortWindow.recordFailure(20, 'err');

      // At 2100, cutoff is 1100: success at 1000 evicted, failure at 1500 remains
      now = 2100;
      const partial = shortWindow.getSnapshot();
      expect(partial.lastSuccessTime).toBeUndefined();
      expect(partial.lastFailureTime).toBe(1500);

      // At 2600, cutoff is 1600: both entries evicted
      now = 2600;
      const empty = shortWindow.getSnapshot();
      expect(empty.lastSuccessTime).toBeUndefined();
      expect(empty.lastFailureTime).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('MetricsRegistry', () => {
  beforeEach(() => {
    MetricsRegistry.clear();
  });

  it('should create and cache collectors', () => {
    const c1 = MetricsRegistry.getOrCreate('test');
    const c2 = MetricsRegistry.getOrCreate('test');
    expect(c1).toBe(c2);
  });

  it('should return different collectors for different names', () => {
    const c1 = MetricsRegistry.getOrCreate('a');
    const c2 = MetricsRegistry.getOrCreate('b');
    expect(c1).not.toBe(c2);
  });

  it('should get all snapshots', () => {
    MetricsRegistry.getOrCreate('a').recordSuccess(100);
    MetricsRegistry.getOrCreate('b').recordFailure(200);

    const snapshots = MetricsRegistry.getAllSnapshots();
    expect(Object.keys(snapshots)).toHaveLength(2);
    expect(snapshots['a'].totalCalls).toBe(1);
    expect(snapshots['b'].totalCalls).toBe(1);
  });
});
