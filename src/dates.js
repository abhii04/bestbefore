export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

const UNIT_DAYS = { d: 1, w: 7, m: 30, y: 365 };

/** Accepts a date ("2027-06-01") or, when `from` is given, a distance from it ("90d", "2y"). */
export function parseWhen(text, from) {
  const distance = /^(\d+)([dwmy])$/.exec(text);
  if (distance && from !== undefined) return from + distance[1] * UNIT_DAYS[distance[2]] * DAY;
  const time = /^\d{4}-\d{2}-\d{2}/.test(text) ? Date.parse(text) : NaN;
  if (Number.isNaN(time)) throw new RangeError(`cannot read "${text}" as a date`);
  return time;
}

/** Dates to try first: dense near `from`, then doubling, always ending on `until`. */
export function probeDates(from, until) {
  const days = [1, 7, 30, 90, 180];
  for (let d = 365; from + d * DAY < until; d *= 2) days.push(d);
  return [...days.map((d) => from + d * DAY).filter((t) => t < until), until];
}

export const formatDay = (time) => new Date(time).toISOString().slice(0, 10);
export const formatMinute = (time) => new Date(time).toISOString().slice(0, 16).replace('T', ' ');
