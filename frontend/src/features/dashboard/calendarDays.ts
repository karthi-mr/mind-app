const DAY = 24 * 60 * 60 * 1000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The days shown for a month: whole weeks from Monday, covering the month. */
export function monthDays(year: number, month: number): string[] {
  const first = Date.UTC(year, month, 1);
  const lead = (new Date(first).getUTCDay() + 6) % 7; // days since Monday
  const last = Date.UTC(year, month + 1, 0);
  const trail = 6 - ((new Date(last).getUTCDay() + 6) % 7);
  const days: string[] = [];
  for (let t = first - lead * DAY; t <= last + trail * DAY; t += DAY) days.push(dayOf(t));
  return days;
}
