/**
 * A running loft for a page on the canvas. It is one in the page itself, where
 * somebody is signed in already (`sandbox.ts`), or the one `LOFT_ADDR` names:
 * whoever is signed in there, or a form to sign in with a password. For design
 * only; the app's own way in is `src/main.tsx`.
 *
 * @module
 */

import { Alert, Box, Button, FormField, Stack, Text } from '@lesomnus/nox'
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'

import { callAs, localize } from '../src/api.js'
import { Shell } from '../src/app/shell.js'
import { CatalogProvider } from '../src/catalog.js'
import { Rpc } from '../src/rpc.js'
import { SessionProvider, sessions, type Session } from '../src/session.js'

/** The loft in the page, where Studio was started with one. Importing it starts it, which a view with its examples has no use for. */
const inPage = import.meta.env.VITE_PAYDAY_SANDBOX !== undefined
type Sandbox = typeof import('./sandbox.js')

/** The app around a page. */
export function Around(props: { children: ReactNode }): ReactNode {
	return <Shell>{props.children}</Shell>
}

/** What the loft in the page is doing until it answers. */
function Waiting(props: { on: Sandbox }): ReactNode {
	const said = useSyncExternalStore(props.on.waiting.subscribe, props.on.waiting.now)
	return (
		<Box padding="lg">
			<Text>{said}</Text>
		</Box>
	)
}

export function Live(props: { address: string; children: ReactNode }): ReactNode {
	const [at, setAt] = useState<'checking' | 'in' | 'out'>('checking')
	const [said, setSaid] = useState('')
	const [session, setSession] = useState<Session | null>(null)
	const check = async () => {
		try {
			const s = await sessions.who()
			if (s === 'out') return setAt('out')
			callAs(s.identity ?? '')
			setSession(s)
			localize({ timezone: s.workspace.timezone })
			setAt('in')
		} catch (err) {
			setSaid(!inPage ? 'loft에 연결할 수 없습니다. LOFT_ADDR 의 서버를 띄우세요.' : `데모 서버가 답하지 않습니다: ${err instanceof Error ? err.message : String(err)}`)
			setAt('out')
		}
	}
	const [sandbox, setSandbox] = useState<Sandbox>()
	useEffect(() => {
		void (async () => {
			if (inPage) {
				const v = await import('./sandbox.js')
				setSandbox(v)
				v.signInAs(props.address)
			}
			await check()
		})()
	}, [])

	if (at === 'checking') return sandbox === undefined ? null : <Waiting on={sandbox} />
	if (at === 'in' && session !== null) {
		return (
			<SessionProvider session={session} signOut={() => {}}>
				<Rpc onRefused={() => void check()}>
					<CatalogProvider>{props.children}</CatalogProvider>
				</Rpc>
			</SessionProvider>
		)
	}
	if (inPage) {
		return (
			<Box padding="lg">
				<Alert tone="danger">{said}</Alert>
			</Box>
		)
	}
	return (
		<Box padding="lg">
			<form
				onSubmit={async (e) => {
					e.preventDefault()
					const f = new FormData(e.currentTarget)
					if ((await sessions.signIn(String(f.get('login')), String(f.get('password')))) !== 'in') return setSaid('로그인하지 못했습니다.')
					setSaid('')
					await check()
				}}
			>
				<Stack gap="md" maxWidth={320}>
					{said !== '' && <Alert tone="danger">{said}</Alert>}
					<FormField label="아이디">
						<input name="login" autoComplete="username" required />
					</FormField>
					<FormField label="비밀번호">
						<input name="password" type="password" autoComplete="current-password" required />
					</FormField>
					<Button type="submit" variant="solid">
						로그인
					</Button>
				</Stack>
			</form>
		</Box>
	)
}
