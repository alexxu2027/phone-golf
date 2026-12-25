// Best rounds, closest shots and the daily streak, kept for each player in this browser.

const dayBefore = (date) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

/** Notes a finished round. kind is 'course', 'nine' or 'pin3' and so on; lower is better. Returns what it means. */
export function noteRound(record, kind, score) {
  const before = record[kind];
  if (before === undefined || score < before) record[kind] = score;
  return { best: record[kind], isNew: before !== undefined && score < before, isFirst: before === undefined };
}

/** Notes a tee shot at a pin. True when it is the closest yet. */
export function noteClosest(record, { left, yards, club }) {
  if (record.closest && record.closest.left <= left) return false;
  record.closest = { left, yards, club };
  return true;
}

/** Only the first finished try each day counts. Returns true if this one did. */
export function noteDaily(record, { date, name, strokes, par }) {
  const last = record.daily;
  if (last && last.date >= date) return false;
  record.daily = { date, name, strokes, par, streak: last?.date === dayBefore(date) ? last.streak + 1 : 1 };
  return true;
}

/** Days in a row, or 0 once a day has been missed. */
export const streakOn = (record, date) => (record?.daily && (record.daily.date === date || record.daily.date === dayBefore(date)) ? record.daily.streak : 0);
