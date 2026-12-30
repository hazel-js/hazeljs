import { getNextExecution } from './next-execution';
import { CronExpression } from './cron.types';

describe('getNextExecution()', () => {
  const next = (expression: string, from: string, timeZone = 'UTC'): string | undefined =>
    getNextExecution(expression, timeZone, new Date(from))?.toISOString();

  it.each([
    [
      'every second',
      CronExpression.EVERY_SECOND,
      '2026-01-01T00:00:00.500Z',
      '2026-01-01T00:00:01',
    ],
    [
      'strictly after now',
      CronExpression.EVERY_HOUR,
      '2026-01-01T10:00:00Z',
      '2026-01-01T11:00:00',
    ],
    ['5-field expressions', '*/15 * * * *', '2026-01-01T10:16:20Z', '2026-01-01T10:30:00'],
    ['weekdays', '0 0 9 * * 1-5', '2026-01-02T09:00:01Z', '2026-01-05T09:00:00'],
    ['year end', CronExpression.EVERY_YEAR, '2026-01-01T00:00:00Z', '2027-01-01T00:00:00'],
    ['leap days', '0 0 0 29 2 *', '2026-01-01T00:00:00Z', '2028-02-29T00:00:00'],
    // node-cron needs both fields to match, unlike classic cron
    ['day of month and weekday', '0 0 0 13 * 5', '2026-01-01T00:00:00Z', '2026-02-13T00:00:00'],
  ])('handles %s', (_name, expression, from, expected) => {
    expect(next(expression, from)).toBe(`${expected}.000Z`);
  });

  it('uses the time zone, including daylight saving changes', () => {
    const daily9 = '0 0 9 * * *';
    expect(next(daily9, '2026-03-07T15:00:00Z', 'America/New_York')).toBe(
      '2026-03-08T13:00:00.000Z'
    );
    expect(next(daily9, '2026-10-31T14:00:00Z', 'America/New_York')).toBe(
      '2026-11-01T14:00:00.000Z'
    );
    expect(next(daily9, '2026-01-01T05:00:00Z', 'Asia/Karachi')).toBe('2026-01-02T04:00:00.000Z');
  });

  it('uses the local time zone by default', () => {
    const from = new Date(2026, 0, 1, 10, 0, 0);
    expect(getNextExecution('0 30 14 * * *', undefined, from)).toEqual(
      new Date(2026, 0, 1, 14, 30, 0)
    );
  });

  it('returns undefined when the expression never matches', () => {
    expect(next('0 0 0 30 2 *', '2026-01-01T00:00:00Z')).toBeUndefined();
  });
});
