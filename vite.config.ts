// /vite.config.ts
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import adapterVercel from '@sveltejs/adapter-vercel';
import adapterBun from '@sveltejs/adapter-bun';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import Icons from 'unplugin-icons/vite';
import { withPwa } from '@vite-pwa/sveltekit';

export default defineConfig({
	plugins: [
		...withPwa(
			{
				preprocess: vitePreprocess(),
				// adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapters
				// for a list. If your environment is not supported or you settled on a
				// specific environment, switch out the adapter.
				adapter: process.env.VERCEL
					? adapterVercel({ runtime: 'bun1.x' })
					: adapterBun({ buildOptions: { compile: { aot: true } } }),
				// Look for a new deploy every 5 minutes (plus on focus and on responses).
				version: { pollInterval: 5 * 60 * 1000 }
			},
			{}
		),
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './.svelte-kit/paraglide', // SvelteKit manages this folder
			strategy: ['localStorage', 'preferredLanguage', 'baseLocale']
		}),
		tailwindcss(),
		Icons({
			compiler: 'svelte',
			autoInstall: false,
			iconCustomizer(collection, icon, props) {
				props.mode = 'url';
			}
		})
	],
	optimizeDeps: {
		// These are only imported lazily, so pre-bundle them up front instead of
		// re-optimizing and reloading the page on first navigation.
		include: ['layerchart', 'd3-scale', 'leaflet', 'uqr']
	},
	build: {
		// Ship the latest ECMAScript: no downleveling for browsers that all
		// support it (Baseline is well past what this app uses).
		target: 'esnext'
	},
	server: {
		allowedHosts: true,
		port: 3021,
		watch: {
			// Vite resolves chokidar 4 here, which matches string entries as exact
			// paths - so use a predicate instead of globs. Skip node_modules, git
			// and everything in .svelte-kit except the generated paraglide files.
			ignored: (path) =>
				/[\\/](node_modules|\.git)[\\/]/.test(path) ||
				(path.includes('.svelte-kit') && !path.includes('paraglide'))
		}
	}
});
