import changelog from '#lib/CHANGELOG.md?raw';
import { parseChangelog } from '#lib/changelog.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	return { releases: parseChangelog(changelog) };
};
