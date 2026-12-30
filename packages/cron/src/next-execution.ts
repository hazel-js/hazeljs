const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
// Leap days can be 8 years apart
const MAX_SEARCH = 9 * 366 * 24 * HOUR;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Returns [second, minute, hour, day, month, weekday], the field order of a cron expression */
function createFieldReader(timeZone?: string): (date: Date) => number[] {
  if (!timeZone) {
    return (d) => [
      d.getSeconds(),
      d.getMinutes(),
      d.getHours(),
      d.getDate(),
      d.getMonth() + 1,
      d.getDay(),
    ];
  }
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    weekday: 'short',
  });
  return (d) => {
    const parts = Object.fromEntries(format.formatToParts(d).map((p) => [p.type, p.value]));
    return [
      Number(parts.second),
      Number(parts.minute),
      Number(parts.hour),
      Number(parts.day),
      Number(parts.month),
      WEEKDAYS.indexOf(parts.weekday),
    ];
  };
}

/**
 * Find the first time after `from` that matches a valid cron expression.
 * node-cron 3 does not expose this, so its own expression parser is used to
 * keep the result in line with when jobs actually run.
 */
export function getNextExecution(
  expression: string,
  timeZone?: string,
  from: Date = new Date()
): Date | undefined {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy, like node-cron itself
  const convert = require('node-cron/src/convert-expression') as (expression: string) => string;
  const allowed = convert(expression)
    .split(' ')
    .map((field) => new Set(field.split(',').map(Number)));
  const readFields = createFieldReader(timeZone);

  let time = (Math.floor(from.getTime() / SECOND) + 1) * SECOND;
  const end = time + MAX_SEARCH;

  while (time < end) {
    const fields = readFields(new Date(time));
    const [second, minute, hour] = fields;
    const matches = fields.map((value, i) => allowed[i].has(value));
    const intoHour = minute * MINUTE + second * SECOND;

    if (!matches[3] || !matches[4] || !matches[5]) {
      // Go to 23:00 first, then to midnight, so a clock change cannot skip part of a day
      time += Math.max(1, 23 - hour) * HOUR - intoHour;
    } else if (!matches[2]) {
      time += HOUR - intoHour;
    } else if (!matches[1]) {
      time += MINUTE - second * SECOND;
    } else if (!matches[0]) {
      time += SECOND;
    } else {
      return new Date(time);
    }
  }
  return undefined;
}
