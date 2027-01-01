// JS-driven transitions (Svelte's transition:/in:/out:/animate: directives) do
// not honour `prefers-reduced-motion` on their own, unlike CSS animations.
// Pass durations through here so they collapse to 0 when the user asks for
// reduced motion.

const prefersReducedMotion =
	typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function motionDuration(ms: number): number {
	return prefersReducedMotion ? 0 : ms;
}
