// src/lib/calendar.ts
/**
 * Small, dependency-free calendar math for the date picker. Months are
 * 1-based everywhere (January = 1), matching how they are written in ISO
 * dates, and all returned dates are local-time ISO strings (YYYY-MM-DD).
 */
export interface MonthDay {
	/** ISO date, YYYY-MM-DD. */
	date: string;
	day: number;
	inMonth: boolean;
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Parse a YYYY-MM-DD string; anything else (or an impossible date) gives null. */
export function parseISODate(
	value: string | null | undefined
): { year: number; month: number; day: number } | null {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
	if (!match) return null;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
	return { year, month, day };
}

/** Format a local date as YYYY-MM-DD (never via toISOString, which shifts time zones). */
export function toISODate(year: number, month: number, day: number): string {
	return `${year}-${pad(month)}-${pad(day)}`;
}

/** Today as a local ISO date. */
export function todayISO(now: Date = new Date()): string {
	return toISODate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Number of days in a month (month is 1-based). */
export function daysInMonth(year: number, month: number): number {
	return new Date(year, month, 0).getDate();
}

/** Step a year/month pair by whole months, rolling over years correctly. */
export function shiftMonth(
	year: number,
	month: number,
	delta: number
): { year: number; month: number } {
	const index = year * 12 + (month - 1) + delta;
	return { year: Math.floor(index / 12), month: (((index % 12) + 12) % 12) + 1 };
}

/**
 * The day cells for a month view, including the trailing days of the
 * previous month and the leading days of the next one, so the grid is always
 * whole weeks. `weekStartsOn` is 0 for Sunday or 1 for Monday.
 */
export function monthGrid(year: number, month: number, weekStartsOn: 0 | 1 = 1): MonthDay[] {
	const first = new Date(year, month - 1, 1);
	const lead = (first.getDay() - weekStartsOn + 7) % 7;
	const total = daysInMonth(year, month);
	const cells: MonthDay[] = [];
	const count = Math.ceil((lead + total) / 7) * 7;

	for (let index = 0; index < count; index += 1) {
		const offset = index - lead;
		const date = new Date(year, month - 1, 1 + offset);
		cells.push({
			date: toISODate(date.getFullYear(), date.getMonth() + 1, date.getDate()),
			day: date.getDate(),
			inMonth: offset >= 0 && offset < total
		});
	}

	return cells;
}

/** Localised "December 2026" heading for the picker. */
export function monthLabel(year: number, month: number, locale = 'en'): string {
	return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
		new Date(year, month - 1, 1)
	);
}
