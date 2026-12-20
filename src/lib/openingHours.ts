// src/lib/openingHours.ts
/**
 * Weekly opening hours of a location.
 *
 * Stored as a JSON string in one column (`businessLocations.openingHours`)
 * and shared by the editor, the location page and the "open now" badge.
 * A missing day means closed; a close time before the open time means the
 * window runs past midnight (e.g. 18:00–02:00).
 */
export type WeekdayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export const WEEKDAY_KEYS: WeekdayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
	mon: 'Monday',
	tue: 'Tuesday',
	wed: 'Wednesday',
	thu: 'Thursday',
	fri: 'Friday',
	sat: 'Saturday',
	sun: 'Sunday'
};

export interface DayHours {
	open: string;
	close: string;
}

export type OpeningHours = Partial<Record<WeekdayKey, DayHours>>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validTime(value: unknown): value is string {
	return typeof value === 'string' && TIME.test(value);
}

/** Read the stored JSON defensively: anything malformed is "no hours". */
export function parseOpeningHours(raw: string | null | undefined): OpeningHours {
	if (!raw) return {};
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return {};
	}
	if (parsed === null || typeof parsed !== 'object') return {};
	const hours: OpeningHours = {};
	for (const key of WEEKDAY_KEYS) {
		const value = (parsed as Record<string, unknown>)[key];
		if (
			value !== null &&
			typeof value === 'object' &&
			validTime((value as DayHours).open) &&
			validTime((value as DayHours).close)
		) {
			hours[key] = { open: (value as DayHours).open, close: (value as DayHours).close };
		}
	}
	return hours;
}

/** The inverse: null when no day is open, so the column stays clean. */
export function serializeOpeningHours(hours: OpeningHours): string | null {
	const clean: OpeningHours = {};
	for (const key of WEEKDAY_KEYS) {
		const day = hours[key];
		if (day && validTime(day.open) && validTime(day.close)) {
			clean[key] = { open: day.open, close: day.close };
		}
	}
	return Object.keys(clean).length > 0 ? JSON.stringify(clean) : null;
}

function toMinutes(value: string): number {
	const [h, m] = value.split(':').map(Number);
	return h * 60 + m;
}

/** The weekday key of a local date. */
export function weekdayOf(date: Date): WeekdayKey {
	// getDay(): 0 = Sunday.
	return WEEKDAY_KEYS[(date.getDay() + 6) % 7];
}

/**
 * Whether the location is open at that moment, counting a window that
 * started yesterday and runs past midnight.
 */
export function isOpenAt(hours: OpeningHours, date: Date): boolean {
	const minutes = date.getHours() * 60 + date.getMinutes();
	const today = hours[weekdayOf(date)];
	if (today) {
		const open = toMinutes(today.open);
		const close = toMinutes(today.close);
		if (close > open ? minutes >= open && minutes < close : minutes >= open) return true;
	}
	const yesterday = new Date(date.getTime() - 24 * 60 * 60 * 1000);
	const before = hours[weekdayOf(yesterday)];
	if (before) {
		const open = toMinutes(before.open);
		const close = toMinutes(before.close);
		if (close <= open && minutes < close) return true;
	}
	return false;
}

/** "09:00–18:00" for one day, or "Closed". */
export function dayLabel(day: DayHours | undefined): string {
	return day ? `${day.open}–${day.close}` : 'Closed';
}

/**
 * A compact line for cards: consecutive days with the same hours are folded,
 * e.g. "Mon–Fri 09:00–18:00 · Sat 10:00–14:00 · Sun closed".
 */
export function hoursSummary(hours: OpeningHours): string {
	const parts: string[] = [];
	let index = 0;
	while (index < WEEKDAY_KEYS.length) {
		const key = WEEKDAY_KEYS[index];
		const day = hours[key];
		if (!day) {
			index++;
			continue;
		}
		const label = `${day.open}–${day.close}`;
		let end = index;
		while (end + 1 < WEEKDAY_KEYS.length) {
			const next = hours[WEEKDAY_KEYS[end + 1]];
			if (!next || next.open !== day.open || next.close !== day.close) break;
			end++;
		}
		const from = WEEKDAY_LABELS[key].slice(0, 3);
		const to = WEEKDAY_LABELS[WEEKDAY_KEYS[end]].slice(0, 3);
		parts.push(`${end > index ? `${from}–${to}` : from} ${label}`);
		index = end + 1;
	}
	return parts.join(' · ');
}
