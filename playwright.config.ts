import { defineConfig, devices } from '@playwright/test';

// Overridable so a run never reuses an unrelated dev server that happens to
// hold the default port (several projects share this machine).
const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 3021);

export default defineConfig({
	testDir: 'e2e',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	// The host is memory-tight; two browser workers are plenty for this suite.
	workers: 2,
	reporter: process.env.CI ? [['github'], ['list']] : 'list',
	use: {
		baseURL: `http://localhost:${PORT}`,
		trace: 'retain-on-failure'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: {
		// Offline mock mode: in-process demo database, in-memory storage, demo sign-in.
		command: `bun run dev -- --port ${PORT} --strictPort`,
		url: `http://localhost:${PORT}`,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
		env: { MOCK: 'true', DATABASE_URL: '' }
	}
});
