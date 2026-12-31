/**
 * Where the page starts: whether anybody is signed in (`session.tsx`), and
 * then the app, or the page of `pages/entry` for who is not in it. It is about
 * the one workspace the deployment serves (D85).
 *
 * With no network the page opens as who it was last signed in as, from what
 * it last saw (`offline.ts`); signing out, or being found signed out, drops
 * everything it kept.
 *
 * @module
 */

import { StrictMode, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

import '../gen/domains.js'
import { callAs, localize } from './api.js'
import { Providers } from './app/providers.js'
import { App } from './app/router.js'
import { useToast } from './app/toasts.js'
import { forget, keepAs, keepOnly, keepTheApp, lastSeen, letGo, seen, setOffline, unreachable } from './offline.js'
import { Closed } from './pages/entry/closed.js'
import { Login } from './pages/entry/login.js'
import { Terminal } from './pages/entry/terminal.js'
import { Checking, Unknown } from './pages/entry/waiting.js'
import { Rpc } from './rpc.js'
import { sessions, type Session, type Ways } from './session.js'

/**
 * Where a sign-out in one tab is said to every other tab of this address: each
 * lets go of what it holds and asks again who is signed in. What this browser
 * kept was forgotten by the tab that signed out (`forget`), for all of them.
 */
const signedOut: BroadcastChannel | undefined = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('loft/signed-out')

type State =
	| { at: 'checking' }
	| { at: 'out'; ways: Ways }
	| { at: 'unknown'; why: string }
	| { at: 'terminal'; session: Session }
	| { at: 'closed'; session: Session }
	| { at: 'in'; session: Session }

function Boot(): ReactNode {
	const toast = useToast()
	const [state, setState] = useState<State>({ at: 'checking' })
	const [ways, setWays] = useState<Ways>({ sso: false, providers: [], password: true })
	const [n, setN] = useState(0)
	// Whose the page is drawn for: the name `GET /session` gave the session it
	// was drawn as, which every call says (`callAs`). Empty for nobody.
	const drawn = useRef('')

	const check = useCallback(async () => {
		setState({ at: 'checking' })
		try {
			let a: Session | 'out'
			let w: Ways
			let fresh = true
			try {
				;[a, w] = await Promise.all([sessions.who(), sessions.ways()])
			} catch (err) {
				// No network: who this browser was signed in as when the server
				// last said, and the pages as they were last seen.
				if (!unreachable(err)) throw err
				const last = await lastSeen<Session, Ways>()
				if (last === undefined) throw new Error('서버에 연결할 수 없습니다. 이 브라우저에서 아직 열어 본 적이 없어 오프라인으로 보여 줄 것이 없습니다.')
				setOffline(true)
				a = last.session
				w = last.ways
				fresh = false
			}
			setWays(w)
			if (a === 'out') {
				// Signed out, or the session ended: the page is nobody's, and
				// keeps and serves nothing as anybody. What they made and could
				// not send waits for them, as a sign-out would not (`letGo`).
				drawn.current = ''
				callAs('')
				void letGo()
				setState({ at: 'out', ways: w })
				return
			}
			drawn.current = a.identity ?? ''
			callAs(drawn.current)
			// Where the dates are, before anything is drawn: the workspace's
			// zone, as the server tells it, and never the browser's (design
			// 7.9) -- for what a closed one says too.
			localize({ timezone: a.workspace.timezone })
			if (fresh) {
				// Kept for this member and the workspace, and for nobody and
				// nowhere else.
				void seen(a, w)
				void keepOnly(a.id, [a.workspace.id])
			}
			// A terminal asking to be signed in as the member (`loft auth login`).
			if (location.pathname === '/cli') {
				setState({ at: 'terminal', session: a })
				return
			}
			if (a.workspace.closed !== undefined) {
				setState({ at: 'closed', session: a })
				return
			}
			keepAs(a.id, a.workspace.id)
			setState({ at: 'in', session: a })
		} catch (err) {
			setState({ at: 'unknown', why: err instanceof Error ? err.message : String(err) })
		}
	}, [])

	useEffect(() => {
		void check()
	}, [check, n])

	// Starting again as whoever is signed in now, holding nothing for the
	// one the page was drawn for.
	const again = useCallback(() => {
		drawn.current = ''
		callAs('')
		keepAs('', '')
		setN((v) => v + 1)
	}, [])

	// A call refused for its session (`Unauthenticated`) asks again who is
	// signed in. Still this page's caller, and it was refused for something
	// else: starting the page again would only lose what is on it. Anybody
	// else, or nobody -- a session that ended, or somebody else's sign-in in
	// another tab -- and the page starts again as whoever that is: the sign-in,
	// with what the first person could not send waiting for them, or the other
	// person's page, which keeps nothing of the first's (`keepOnly`).
	const asking = useRef(false)
	const lost = useCallback(() => {
		if (asking.current || drawn.current === '') return
		asking.current = true
		const was = drawn.current
		sessions
			.who()
			.then((a) => {
				if (a === 'out' || a.identity !== was) again()
			})
			.catch(() => {
				// Not answered: the next call that is refused asks again.
			})
			.finally(() => {
				asking.current = false
			})
	}, [again])

	// Another tab signed out.
	useEffect(() => {
		if (signedOut === undefined) return
		signedOut.addEventListener('message', again)
		return () => signedOut.removeEventListener('message', again)
	}, [again])

	const signOut = useCallback(async () => {
		if (!navigator.onLine) {
			toast('오프라인에서는 로그아웃할 수 없습니다. 연결되면 다시 해 보세요.', 'bad')
			return
		}
		// What this browser kept of theirs goes first, whatever comes next,
		// and every other tab lets go of what it holds (`signedOut`) once the
		// session is over -- or on the way to where it ends.
		const was = drawn.current
		drawn.current = ''
		callAs('')
		await forget()
		if (ways.sso) {
			// To the issuer and back, which ends the page with it.
			signedOut?.postMessage(was)
			sessions.signOutThrough()
			return
		}
		try {
			await sessions.signOut()
		} catch {
			drawn.current = was
			callAs(was)
			toast('서버에 연결할 수 없어 로그아웃하지 못했습니다. 연결되면 다시 해 보세요.', 'bad')
			return
		}
		signedOut?.postMessage(was)
		setState({ at: 'out', ways })
	}, [ways, toast])

	switch (state.at) {
		case 'checking':
			return <Checking />
		case 'out':
			return <Login ways={state.ways} onIn={() => setN((v) => v + 1)} />
		case 'unknown':
			return <Unknown why={state.why} onRetry={() => setN((v) => v + 1)} />
		case 'terminal':
			return <Terminal session={state.session} onSignOut={signOut} />
		case 'closed':
			return <Closed session={state.session} onSignOut={signOut} />
		case 'in':
			return (
				<Rpc onRefused={lost}>
					<App session={state.session} onSignOut={signOut} />
				</Rpc>
			)
	}
}

keepTheApp()

createRoot(document.getElementById('root') as HTMLElement).render(
	<StrictMode>
		<Providers>
			<Boot />
		</Providers>
	</StrictMode>,
)
