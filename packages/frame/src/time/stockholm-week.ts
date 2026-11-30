/**
 * Previous completed Monday–Sunday week in Europe/Stockholm.
 * Bounds are converted to UTC with inclusive start and exclusive end: [start, end).
 */

export type UtcInterval = {
  startUtc: Date;
  endUtc: Date;
};

/**
 * @param referenceInstant - Injected "now" for repeatability (Date or ms).
 */
export function previousStockholmWeek(referenceInstant: Date | number): UtcInterval {
  const ref = typeof referenceInstant === 'number' ? new Date(referenceInstant) : referenceInstant;
  if (Number.isNaN(ref.getTime())) {
    throw new Error('Invalid reference instant.');
  }

  // Interpret calendar date in Europe/Stockholm
  const parts = stockholmParts(ref);
  // Day of week: Mon=0 .. Sun=6 in our indexing
  const dow = stockholmDowMonday0(parts);

  // Start of current Stockholm week (Monday 00:00)
  const currentWeekMonday = addStockholmDays(parts, -dow);

  // Previous week Monday = current Monday - 7 days
  const prevMonday = addStockholmDays(currentWeekMonday, -7);
  const thisMonday = currentWeekMonday;

  const startUtc = stockholmLocalToUtc(prevMonday.year, prevMonday.month, prevMonday.day, 0, 0, 0);
  const endUtc = stockholmLocalToUtc(thisMonday.year, thisMonday.month, thisMonday.day, 0, 0, 0);

  return { startUtc, endUtc };
}

type YMD = { year: number; month: number; day: number };

function stockholmParts(date: Date): YMD {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Stockholm',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const bits = Object.fromEntries(
    fmt
      .formatToParts(date)
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, p.value])
  );
  return {
    year: Number(bits.year),
    month: Number(bits.month),
    day: Number(bits.day),
  };
}

function stockholmDowMonday0(ymd: YMD): number {
  // Use noon UTC on a date that maps correctly — better: format weekday in Stockholm
  const probe = stockholmLocalToUtc(ymd.year, ymd.month, ymd.day, 12, 0, 0);
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Stockholm',
    weekday: 'short',
  }).format(probe);
  const map: Record<string, number> = {
    Mon: 0,
    Tue: 1,
    Wed: 2,
    Thu: 3,
    Fri: 4,
    Sat: 5,
    Sun: 6,
  };
  return map[weekday] ?? 0;
}

function addStockholmDays(ymd: YMD, delta: number): YMD {
  // Use UTC noon arithmetic then re-read Stockholm calendar date
  const utc = stockholmLocalToUtc(ymd.year, ymd.month, ymd.day, 12, 0, 0);
  const shifted = new Date(utc.getTime() + delta * 24 * 60 * 60 * 1000);
  return stockholmParts(shifted);
}

/**
 * Convert a Europe/Stockholm wall time to a UTC Date.
 * Handles DST by binary-searching the UTC instant whose Stockholm local parts match.
 */
export function stockholmLocalToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number
): Date {
  // Initial guess: treat as UTC then correct
  let guess = Date.UTC(year, month - 1, day, hour, minute, second);
  for (let i = 0; i < 5; i++) {
    const local = stockholmDateTimeParts(new Date(guess));
    const targetAsMinutes = (((year * 12 + month) * 31 + day) * 24 + hour) * 60 + minute;
    const actualAsMinutes =
      (((local.year * 12 + local.month) * 31 + local.day) * 24 + local.hour) * 60 + local.minute;
    const diffMinutes = targetAsMinutes - actualAsMinutes;
    if (diffMinutes === 0 && local.second === second) {
      // also align seconds
      const secDiff = second - local.second;
      return new Date(guess + secDiff * 1000);
    }
    guess += diffMinutes * 60 * 1000;
  }
  // Fallback fine-tune seconds
  const local = stockholmDateTimeParts(new Date(guess));
  guess += (second - local.second) * 1000;
  return new Date(guess);
}

function stockholmDateTimeParts(
  date: Date
): YMD & { hour: number; minute: number; second: number } {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Stockholm',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const bits = Object.fromEntries(
    fmt
      .formatToParts(date)
      .filter((p) => p.type !== 'literal')
      .map((p) => [p.type, p.value])
  );
  return {
    year: Number(bits.year),
    month: Number(bits.month),
    day: Number(bits.day),
    hour: Number(bits.hour),
    minute: Number(bits.minute),
    second: Number(bits.second),
  };
}
