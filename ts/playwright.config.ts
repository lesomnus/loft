import { defineConfig, devices } from '@playwright/test'

// The browser tests (plan.md M3): the main flows, driven through the built page
// as people do, against a loft of their own that `e2e/serve.sh` builds from
// this checkout and starts with `init --demo` -- on SQLite, or with
// E2E_POSTGRES on databases of its own there, made fresh every run; and with
// E2E_OPENSEARCH searching on that cluster, on indexes of its own.
// `npx playwright test`, on a desk as in CI; docs/dev/testing.md has the rest.
//
// Four of them, since one signs people in through an issuer (`auth.sso`), the
// test's own (e2e/issuer.sh), which the others have no reason to ask; one
// bills its workspace: to a levyan of the test's own (`app.billing.levyan`,
// e2e/levyan.sh), which no other has; and one is for the tests that change
// where the workspace is and what it keeps. A deployment serves one workspace
// (D85), and the dates and amounts of every other test are in it.
const port = Number(process.env.E2E_PORT ?? 18510)
const app = `http://127.0.0.1:${port}`
const sso = `http://127.0.0.1:${port + 20}`
const issuer = `http://127.0.0.1:${port + 30}`
const billing = `http://127.0.0.1:${port + 40}`
const workspace = `http://127.0.0.1:${port + 60}`
// levyan's gRPC, which the billing server reaches, and where a test tells it
// what to say of a workspace.
const levyan = port + 50
const levyanControl = `http://127.0.0.1:${levyan + 1}`

// Playwright stops a web server by killing it (SIGKILL, with no
// `gracefulShutdown` set), so a server has nothing to clean up on its way out:
// what it leaves is in test-results/, which the next run empties first.
const server = (at: number, ...args: string[]) => ({
	command: ['sh', 'e2e/serve.sh', String(at), ...args].join(' '),
	url: `http://127.0.0.1:${at}/`,
	// Building loft when E2E_LOFT names none, and `init --demo`, which makes
	// fifty accounts.
	timeout: 180_000,
	reuseExistingServer: false,
})

// Which of the four to run, `E2E_ONLY=app` or `app,sso`: only their servers are
// started, for whoever runs the tests of what they are changing. All, unsaid.
const only = process.env.E2E_ONLY?.split(',')
const wanted = (name: string): boolean => only === undefined || only.includes(name)

export default defineConfig({
	testDir: 'e2e',
	forbidOnly: !!process.env.CI,
	// A test that passes on a second try is a test that fails; it is fixed,
	// not retried.
	retries: 0,
	reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
	timeout: 30_000,
	expect: { timeout: 10_000 },
	use: {
		...devices['Desktop Chrome'],
		// The app is written for, and its days are counted in, Korea.
		locale: 'ko-KR',
		// A date field is written in the browser's own language.
		launchOptions: { env: { ...process.env, LANGUAGE: 'ko' } },
		timezoneId: 'Asia/Seoul',
		// The page registers a service worker that keeps the app for offline
		// use; a test asks the server every time.
		serviceWorkers: 'block',
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
	},
	projects: [
		{ name: 'app', testIgnore: /(sso|billing|settings)\.spec\.ts/, use: { baseURL: app } },
		{ name: 'sso', testMatch: /sso\.spec\.ts/, use: { baseURL: sso }, metadata: { issuer } },
		{ name: 'billing', testMatch: /billing\.spec\.ts/, use: { baseURL: billing }, metadata: { levyan: levyanControl } },
		{ name: 'workspace', testMatch: /settings\.spec\.ts/, use: { baseURL: workspace } },
	].filter((p) => wanted(p.name)),
	webServer: [
		{ of: 'app', ...server(port) },
		{ of: 'sso', ...server(port + 20, 'sso', issuer) },
		// Before the server that bills to it, which measures every workspace
		// as it starts.
		{
			of: 'billing',
			command: `sh e2e/levyan.sh ${levyan}`,
			url: `${levyanControl}/healthz`,
			timeout: 180_000,
			reuseExistingServer: false,
		},
		{ of: 'billing', ...server(port + 40, 'billing', String(levyan)) },
		{ of: 'workspace', ...server(port + 60) },
		{
			of: 'sso',
			command: `sh e2e/issuer.sh ${port + 30} ${sso}`,
			url: `${issuer}/.well-known/openid-configuration`,
			timeout: 180_000,
			reuseExistingServer: false,
		},
	]
		.filter((s) => wanted(s.of))
		.map(({ of: _, ...s }) => s),
})
