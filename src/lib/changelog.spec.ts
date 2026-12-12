import { describe, expect, it } from 'vitest';
import { parseChangelog, parseInline } from './changelog.js';

const SAMPLE = `# Changelog

Some preamble that is not a release.

## [Unreleased] - 2026-12-12

### Added

- A new thing with \`code\`.
- A second thing
  that continues on the next line.

### Fixed

- A bug.

## [0.1.0] - 2025-10-15

### Added

- First release.

### Security

- Nothing yet.
`;

describe('parseChangelog', () => {
	it('reads releases, dates and groups', () => {
		const releases = parseChangelog(SAMPLE);
		expect(releases).toHaveLength(2);
		expect(releases[0]).toMatchObject({
			version: 'Unreleased',
			date: '2026-12-12',
			unreleased: true
		});
		expect(releases[0].groups.map((group) => group.kind)).toEqual(['added', 'fixed']);
		expect(releases[1]).toMatchObject({ version: '0.1.0', date: '2025-10-15', unreleased: false });
	});

	it('keeps list items and joins indented continuations', () => {
		const [release] = parseChangelog(SAMPLE);
		expect(release.groups[0].items).toEqual([
			'A new thing with `code`.',
			'A second thing that continues on the next line.'
		]);
		expect(release.groups[1].items).toEqual(['A bug.']);
	});

	it('ignores text outside a release and unknown headings', () => {
		const releases = parseChangelog(
			'# Changelog\n\n- orphan item\n\n## [1.0.0]\n\n### Notes\n\n- kept'
		);
		expect(releases).toHaveLength(1);
		expect(releases[0]).toMatchObject({ version: '1.0.0', date: null });
		expect(releases[0].groups[0]).toMatchObject({
			kind: 'changed',
			title: 'Notes',
			items: ['kept']
		});
	});

	it('returns an empty list for empty input', () => {
		expect(parseChangelog('')).toEqual([]);
	});
});

describe('parseInline', () => {
	it('returns plain text untouched', () => {
		expect(parseInline('just words')).toEqual([{ type: 'text', text: 'just words' }]);
	});

	it('splits code spans, bold text and links', () => {
		expect(parseInline('Use `a < b` and **be bold**, see [docs](https://example.com).')).toEqual([
			{ type: 'text', text: 'Use ' },
			{ type: 'code', text: 'a < b' },
			{ type: 'text', text: ' and ' },
			{ type: 'bold', text: 'be bold' },
			{ type: 'text', text: ', see ' },
			{ type: 'link', text: 'docs', href: 'https://example.com' },
			{ type: 'text', text: '.' }
		]);
	});

	it('does not format markdown inside code spans', () => {
		expect(parseInline('`**not bold**`')).toEqual([{ type: 'code', text: '**not bold**' }]);
	});

	it('keeps raw HTML as text', () => {
		expect(parseInline('<img src=x onerror="alert(1)">')).toEqual([
			{ type: 'text', text: '<img src=x onerror="alert(1)">' }
		]);
	});
});
