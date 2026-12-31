// `npm run studio`: Nox Studio on a loft in the page, which this builds first
// (`wasm/main.go`), or with LOFT_ADDR on the server it names (docs/dev/studio.md).
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

if (!process.env.LOFT_ADDR) {
	console.log('데모 서버를 빌드합니다. 처음에는 몇 분 걸립니다.')
	// All new at every start, and the page starts its data again for a module
	// that is.
	if (spawnSync('go', ['version']).error) {
		console.error('Go가 없습니다. go.mod 에 적힌 버전을 설치하거나, 떠 있는 서버를 쓰세요: LOFT_ADDR=http://localhost:8080 npm run studio')
		process.exit(1)
	}
	const made = spawnSync('bash', [fileURLToPath(new URL('../../scripts/sandbox.sh', import.meta.url))], { stdio: 'inherit' })
	if (made.status !== 0) process.exit(made.status ?? 1)
	process.env.VITE_PAYDAY_SANDBOX = 'shared'
}
await import('../node_modules/@lesomnus/nox-studio/apps/studio/package/cli.mjs')
