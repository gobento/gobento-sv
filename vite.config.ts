// /vite.config.ts
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import adapter from '@sveltejs/adapter-auto';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import Icons from 'unplugin-icons/vite';
import { withPwa } from '@vite-pwa/sveltekit';

export default defineConfig({
	plugins: [
		...withPwa(
			{
				preprocess: vitePreprocess(),
				// adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapter-auto
				// for a list. If your environment is not supported, or you settled on a
				// specific environment, switch out the adapter.
				adapter: adapter(),
				// Look for a new deploy every 5 minutes (plus on focus and on responses).
				version: { pollInterval: 5 * 60 * 1000 }
			},
			{
				devOptions: {
					enabled: true,
					type: 'module'
				}
			}
		),
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './.svelte-kit/paraglide', // SvelteKit manages this folder
			strategy: ['localStorage', 'preferredLanguage', 'baseLocale']
		}),
		tailwindcss({ optimize: { minify: true } }),
		Icons({
			compiler: 'svelte',
			autoInstall: true,
			iconCustomizer(collection, icon, props) {
				props.mode = 'url';
			}
		})
	],
	server: {
		allowedHosts: true,
		port: 3021,
		watch: {
			ignored: ['!**/paraglide/**'] // Force watch paraglide
		}
	}
});
