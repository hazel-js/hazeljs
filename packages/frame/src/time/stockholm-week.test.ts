import { previousStockholmWeek, stockholmLocalToUtc } from './stockholm-week';

describe('Europe/Stockholm week bounds', () => {
  it('returns previous Mon–Sun as [start,end) in UTC', () => {
    // Wednesday 2024-03-20 12:00 Stockholm (CET, UTC+1) → previous week Mon 2024-03-11 .. Mon 2024-03-18
    const ref = stockholmLocalToUtc(2024, 3, 20, 12, 0, 0);
    const { startUtc, endUtc } = previousStockholmWeek(ref);
    expect(startUtc.toISOString()).toBe(stockholmLocalToUtc(2024, 3, 11, 0, 0, 0).toISOString());
    expect(endUtc.toISOString()).toBe(stockholmLocalToUtc(2024, 3, 18, 0, 0, 0).toISOString());
  });

  it('handles spring DST transition week', () => {
    // Reference after DST spring forward 2024-03-31: previous week includes 2024-03-25..2024-03-31
    const ref = stockholmLocalToUtc(2024, 4, 3, 10, 0, 0); // Wed after DST
    const { startUtc, endUtc } = previousStockholmWeek(ref);
    // Previous Monday is 2024-03-25 00:00 Stockholm (CET)
    expect(startUtc.toISOString()).toBe(stockholmLocalToUtc(2024, 3, 25, 0, 0, 0).toISOString());
    // End is 2024-04-01 00:00 Stockholm (CEST after spring forward)
    expect(endUtc.toISOString()).toBe(stockholmLocalToUtc(2024, 4, 1, 0, 0, 0).toISOString());
    // Spring forward: local Sunday 2024-03-31 02:00 → 03:00; week still [Mon, next Mon)
    expect(endUtc.getTime() - startUtc.getTime()).toBeGreaterThan(6 * 24 * 3600 * 1000);
  });

  it('handles autumn DST transition week', () => {
    // Reference 2024-11-06 (Wed); previous week Mon 2024-10-28 .. Mon 2024-11-04 (includes fall back)
    const ref = stockholmLocalToUtc(2024, 11, 6, 12, 0, 0);
    const { startUtc, endUtc } = previousStockholmWeek(ref);
    expect(startUtc.toISOString()).toBe(stockholmLocalToUtc(2024, 10, 28, 0, 0, 0).toISOString());
    expect(endUtc.toISOString()).toBe(stockholmLocalToUtc(2024, 11, 4, 0, 0, 0).toISOString());
  });
});
