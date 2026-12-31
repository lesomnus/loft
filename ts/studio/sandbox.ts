/**
 * A loft in the page (`wasm/main.go`), for Studio with no server to ask: the
 * people and things `loft init --demo` makes, and whoever the page's address
 * names already signed in. Importing it puts it under the app's calls and
 * session.
 *
 * Every frame of Studio is a page of its own. One of them runs the server for
 * all (`mode: 'shared'`), and what is written stays in the browser over a
 * reload. `npm run studio` builds the server afresh, which starts the data
 * again.
 *
 * @module
 */

import { createClient } from '@connectrpc/connect'
import { start, withHeaders } from '@lesomnus/payday/sandbox'

import { idStr, PartyService, setTransport } from '../src/api.js'
import { setSessionSource } from '../src/session.js'
// What `start.mjs` builds. An address with no hash in it, on the dev server, which is how a new build is noticed.
import wasmExec from './.sandbox/wasm_exec.js?url'
import url from './.sandbox/app.wasm?url'
import demo from './.sandbox/demo.sql?url'
import worker from './sandbox-worker.ts?worker&url'

/** Who a page is drawn for when its address names nobody: an administrator with things of their own. */
const SOMEBODY = 'gunwoo-lee'

const listeners = new Set<() => void>()
let said = '데모 서버를 여는 중'

function say(v: string): void {
	said = v
	for (const f of listeners) f()
}

/** What the sandbox is doing until it answers, for `useSyncExternalStore`. */
export const waiting = {
	subscribe(f: () => void): () => void {
		listeners.add(f)
		return () => listeners.delete(f)
	},
	now: () => said,
}

const box = start({
	server: { name: 'loft-studio', worker, url, wasmExec },
	mode: 'shared',
	env: { LOFT_DEMO_URL: new URL(demo, location.origin).href },
	// It puts the demo's data in before it answers, and a slow machine is slow.
	readyTimeoutMs: 180_000,
	onProgress: (v) => say(v.total === 0 ? '데모 서버를 읽는 중' : `데모 서버를 읽는 중 ${Math.floor((v.loaded / v.total) * 100)}%`),
	onBoot: (v) => say(v.step === 'compiling' ? '데모 서버를 준비하는 중' : v.step === 'waiting' ? '다른 화면의 데모 서버를 기다리는 중' : '데모 서버를 여는 중'),
	onStartupLog: (v) => say(v.message),
})

// Data started again is of other rows than this page has drawn.
void box.then((b) => {
	const drawn = b.state.generation
	b.watch((s) => {
		if (s.generation !== undefined && s.generation !== drawn) location.reload()
	})
})

const elsewhere = () => {
	throw new Error('데모에는 로그인이 없습니다. 주소에 ?as=<아이디> 를 붙이면 그 사람으로 봅니다.')
}

/** Has the page be somebody's: whom its address names (`/stock?as=minjun-kim`), or {@link SOMEBODY}. */
export function signInAs(address: string): void {
	const who = new URL(address, location.origin).searchParams.get('as') ?? SOMEBODY
	const over = box.then((b) => withHeaders(b.transport, { authorization: `Plain @loft/${who}` }))
	const transport = {
		unary: (async (...a) => (await over).unary(...a)) as Awaited<typeof over>['unary'],
		stream: (async (...a) => (await over).stream(...a)) as Awaited<typeof over>['stream'],
	}
	setTransport(transport)

	const party = createClient(PartyService, transport)
	setSessionSource({
		async who() {
			const me = await party.me({})
			return {
				id: idStr(me.holder?.id),
				login: me.holder?.alias ?? who,
				name: me.holder?.name ?? '',
				identity: who,
				workspace: {
					id: idStr(me.tenant?.id),
					alias: me.tenant?.alias ?? '',
					name: me.workspaceName,
					timezone: me.timezone,
				},
			}
		},
		ways: async () => ({ sso: false, providers: [], password: false }),
		signOut: async () => {},
		signIn: elsewhere,
		signInThrough: elsewhere,
		signOutThrough: elsewhere,
		terminal: elsewhere,
		answerTerminal: elsewhere,
	})
}
