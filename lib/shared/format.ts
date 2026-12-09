/* Date and time formatting used across the UI. Dates without a time ("2026-12-08") are always read as
 * local days, never as UTC midnight, so they do not shift a day west of Greenwich. */

const pad = (n: number) => String(n).padStart(2, "0");

/** Local calendar day of a Date as "YYYY-MM-DD". */
export const isoDay = (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "YYYY-MM-DD" → local midnight Date. */
export const parseDay = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d || 1);
};

/** "YYYY-MM-DD" or a full ISO timestamp → Date. */
export const parseDateTime = (value: string) => (value.length === 10 ? parseDay(value) : new Date(value));

/** 24-hour clock time: "09:30". */
export const clock = (d: Date | string) =>
  new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

/** "Dec 8", with the year only when it is not this year. */
export const shortDate = (iso: string) =>
  parseDay(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: Number(iso.slice(0, 4)) === new Date().getFullYear() ? undefined : "numeric",
  });

/** "Tue, Dec 8" (or with `long`: "Tuesday, Dec 8"), with the year only when it is not this year. */
export const dayLabel = (iso: string, long = false) =>
  parseDay(iso).toLocaleDateString("en-US", {
    weekday: long ? "long" : "short",
    month: "short",
    day: "numeric",
    year: Number(iso.slice(0, 4)) === new Date().getFullYear() ? undefined : "numeric",
  });

/** A length of time in minutes: "45 min", "2 h 5 min". */
export const minutesLabel = (minutes: number) => {
  const m = Math.max(0, Math.round(minutes));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
};

/** Relative time: "just now", "12 min ago", "3 h ago", "4 d ago". */
export function ago(iso: string, now = Date.now()) {
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 36 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

/** Compact duration for dense rows: "<1m", "12m", "3h 5m", "4d". */
export function compactDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return "<1m";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h${m % 60 ? ` ${m % 60}m` : ""}` : `${Math.floor(h / 24)}d`;
}
