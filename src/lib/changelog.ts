// src/lib/changelog.ts
/**
 * Tiny parser for the subset of Keep a Changelog markdown used by
 * CHANGELOG.md. No markdown dependency: releases, change groups and list
 * items become plain data, and inline formatting becomes a list of typed
 * segments the page can render without ever injecting HTML.
 */
export type ChangeKind = 'added' | 'changed' | 'deprecated' | 'removed' | 'fixed' | 'security';

export interface ChangeGroup {
	kind: ChangeKind;
	title: string;
	items: string[];
}

export interface Release {
	version: string;
	date: string | null;
	unreleased: boolean;
	groups: ChangeGroup[];
}

export type InlineSegment =
	| { type: 'text'; text: string }
	| { type: 'code'; text: string }
	| { type: 'bold'; text: string }
	| { type: 'link'; text: string; href: string };

const KIND_BY_TITLE: Record<string, ChangeKind> = {
	added: 'added',
	changed: 'changed',
	deprecated: 'deprecated',
	removed: 'removed',
	fixed: 'fixed',
	security: 'security'
};

/** Parse Keep a Changelog markdown into releases, newest first. */
export function parseChangelog(markdown: string): Release[] {
	const releases: Release[] = [];
	let release: Release | null = null;
	let group: ChangeGroup | null = null;

	for (const rawLine of markdown.split(/\r?\n/)) {
		const line = rawLine.trimEnd();

		const releaseMatch = /^##\s+(?:\[([^\]]+)\])?(?:\s*-\s*(\d{4}-\d{2}-\d{2}))?\s*$/.exec(line);
		if (releaseMatch) {
			const version = releaseMatch[1]?.trim() || 'Unreleased';
			release = {
				version,
				date: releaseMatch[2] ?? null,
				unreleased: version.toLowerCase() === 'unreleased',
				groups: []
			};
			releases.push(release);
			group = null;
			continue;
		}

		if (!release) continue;

		const groupMatch = /^###\s+(.+)$/.exec(line);
		if (groupMatch) {
			const title = groupMatch[1].trim();
			group = { kind: KIND_BY_TITLE[title.toLowerCase()] ?? 'changed', title, items: [] };
			release.groups.push(group);
			continue;
		}

		const itemMatch = /^[-*]\s+(.+)$/.exec(line);
		if (itemMatch && group) {
			group.items.push(itemMatch[1].trim());
			continue;
		}

		// Indented continuation of the previous item.
		if (/^\s{2,}\S/.test(rawLine) && group && group.items.length > 0) {
			group.items[group.items.length - 1] += ' ' + line.trim();
		}
	}

	return releases;
}

/**
 * Split the inline markdown used in the changelog (code spans, bold text
 * and [links](url)) into typed segments. Everything else is plain text, so
 * the renderer never has to trust a string as HTML.
 */
export function parseInline(text: string): InlineSegment[] {
	const segments: InlineSegment[] = [];

	for (const part of text.split(/(`[^`]+`)/g)) {
		if (part.startsWith('`') && part.endsWith('`') && part.length > 1) {
			segments.push({ type: 'code', text: part.slice(1, -1) });
			continue;
		}

		const pattern = /(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g;
		let last = 0;
		for (const match of part.matchAll(pattern)) {
			if (match.index > last) {
				segments.push({ type: 'text', text: part.slice(last, match.index) });
			}
			const token = match[0];
			if (token.startsWith('**')) {
				segments.push({ type: 'bold', text: token.slice(2, -2) });
			} else {
				const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token);
				if (link) segments.push({ type: 'link', text: link[1], href: link[2] });
			}
			last = match.index + token.length;
		}
		if (last < part.length) segments.push({ type: 'text', text: part.slice(last) });
	}

	return segments.filter((segment) => segment.type !== 'text' || segment.text.length > 0);
}
