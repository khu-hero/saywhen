// Calendar arithmetic on plain 'YYYY-MM-DD' strings. No time zones here on purpose:
// a plan says "Friday at 3", not an instant in UTC.

const DAY = 86400000;
const ms = (iso) => Date.parse(`${iso}T00:00:00Z`);

export const toIso = (y, m, d) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return t.toISOString().slice(0, 10);
};
export const addDays = (iso, n) => new Date(ms(iso) + n * DAY).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
/** Monday is 0, Sunday is 6. */
export const weekday = (iso) => (new Date(ms(iso)).getUTCDay() + 6) % 7;
export const weekStart = (iso) => addDays(iso, -weekday(iso));
export const parts = (iso) => iso.split('-').map(Number);

/** A month and day without a year means the next time that day comes round. */
export const nextMonthDay = (today, month, day) => {
  const [y] = parts(today);
  for (let year = y; year < y + 5; year += 1) {
    const iso = toIso(year, month, day);
    if (iso && iso >= today) return iso;
  }
  return null;
};

/** A bare day number means this month, or the next month that has it. */
export const nextDayOfMonth = (today, day) => {
  let [y, m] = parts(today);
  for (let i = 0; i < 13; i += 1) {
    const iso = toIso(y, m, day);
    if (iso && iso >= today) return iso;
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return null;
};
