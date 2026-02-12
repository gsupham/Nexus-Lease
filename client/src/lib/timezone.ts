export function localTimeToUtc(
  year: number, month: number, day: number,
  hour: number, minute: number, timezone: string
): Date {
  const utcRef = new Date(Date.UTC(year, month, day, hour, minute, 0, 0));
  const tzStr = utcRef.toLocaleString('en-US', { timeZone: timezone });
  const tzDate = new Date(tzStr);
  const offset = tzDate.getTime() - utcRef.getTime();
  return new Date(utcRef.getTime() - offset);
}

export function getDayInTimezone(utcDate: Date, timezone: string): {
  year: number; month: number; day: number; dayOfWeek: number;
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
  }).formatToParts(utcDate);
  const year = parseInt(parts.find(p => p.type === 'year')!.value);
  const month = parseInt(parts.find(p => p.type === 'month')!.value) - 1;
  const day = parseInt(parts.find(p => p.type === 'day')!.value);
  const weekdayStr = parts.find(p => p.type === 'weekday')!.value.toLowerCase();
  const weekdays: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
  return { year, month, day, dayOfWeek: weekdays[weekdayStr] ?? 0 };
}

export function getHourInTimezone(utcDate: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    hour: 'numeric', hour12: false,
  }).formatToParts(utcDate);
  const hourStr = parts.find(p => p.type === 'hour')!.value;
  return parseInt(hourStr) % 24;
}

export function formatInTimezone(utcDate: Date | string, timezone: string, options?: Intl.DateTimeFormatOptions): string {
  const d = typeof utcDate === 'string' ? new Date(utcDate) : utcDate;
  return d.toLocaleString('en-US', { timeZone: timezone, ...options });
}

export function formatTimeInTimezone(utcDate: Date | string, timezone: string): string {
  return formatInTimezone(utcDate, timezone, { hour: 'numeric', minute: '2-digit' });
}

export function formatDateInTimezone(utcDate: Date | string, timezone: string): string {
  return formatInTimezone(utcDate, timezone, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatFullDateInTimezone(utcDate: Date | string, timezone: string): string {
  return formatInTimezone(utcDate, timezone, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTimeInTimezone(utcDate: Date | string, timezone: string): string {
  return formatInTimezone(utcDate, timezone, {
    month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
}

export function getLocalDateString(utcDate: Date, timezone: string): string {
  const info = getDayInTimezone(utcDate, timezone);
  const m = String(info.month + 1).padStart(2, '0');
  const d = String(info.day).padStart(2, '0');
  return `${info.year}-${m}-${d}`;
}

export function timezoneAbbreviation(timezone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, timeZoneName: 'short',
  }).formatToParts(new Date()).find(p => p.type === 'timeZoneName')?.value || timezone;
}
