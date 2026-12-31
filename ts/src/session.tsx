/**
 * Who is signed in, and every way in and out: all the page asks of a server
 * that is not an RPC. The pages ask here and none of them fetches; what
 * answers is a {@link SessionSource}, which is the server's HTTP unless
 * something else is put in its place (`setSessionSource`) -- as something else
 * may carry the RPCs (`setTransport`, api.ts).
 *
 * The session is an HttpOnly cookie, so the page never holds a credential.
 *
 * @module
 */

import { createContext, useContext, type ReactNode } from 'react'

/**
 * The workspace the deployment serves (D85), as `GET /session` tells the page
 * of it before it calls anything: enough to draw what a closed one shows,
 * since every call into it is refused (D83).
 */
export interface Workspace {
	id: string
	alias: string
	/** What it is called as it keeps it, or its address for one that keeps none. */
	name: string
	/** Where its dates are drawn: its own zone, or the deployment's. */
	timezone?: string
	/** When it was closed, and when it goes unless an operator restores it (D29). */
	closed?: string
	destroy?: string
}

/** Who this browser is signed in as, as `GET /session` answers it. */
export interface Session {
	/** The member, which is their holder at roster too (D85). */
	id: string
	login: string
	name: string
	/** The methods the session is narrowed to (`loft auth login --allow`, D33); absent is all. */
	allow?: string[]
	/**
	 * Whether this deployment's workspace is billed, by levyan: what the page
	 * offers its billing for (design 7.9).
	 */
	billing?: boolean
	/**
	 * What the session asking lets its caller see, as a name: what the page
	 * keeps its answers and its unsent writes for, and says on every call
	 * (`callAs`). Another sign-in of the same person is the same name.
	 */
	identity: string
	workspace: Workspace
}

/** One way in the sign-in page offers: a connection of the tenant at roster. */
export interface Provider {
	connection: string
	label: string
	mark?: string
}

/** How somebody signs in here, as `GET /sso` answers it. */
export interface Ways {
	/** Whether there is an issuer at all, and which of its connections to draw. */
	sso: boolean
	providers: Provider[]
	/** Whether the password form is offered beside them. */
	password: boolean
}

/**
 * What a password came to: in; the wrong one; somebody roster binds no role of
 * Loft's (D89); half a sign-in, where roster asks for more than a password;
 * roster not there to ask; or another answer, by its status.
 */
export type SignedIn = 'in' | 'wrong' | 'norole' | 'second-factor' | 'unavailable' | { status: number }

/** What the server shows of a terminal waiting to be signed in (`loft auth login`, `server/clilogin`). */
export interface TerminalRequest {
	code: string
	client: string
	origin: string
	created: string
	expires: string
	/** The methods it asked to be narrowed to (`loft auth login --allow`); absent is all of the member's. */
	allow?: string[]
}

/** What answers the page about sessions. Each fails, by throwing, only where it could not be answered. */
export interface SessionSource {
	who(): Promise<Session | 'out'>
	ways(): Promise<Ways>
	signIn(login: string, password: string): Promise<SignedIn>
	signOut(): Promise<void>
	/** Leave the page for the issuer, and come back to where it was, signed in. */
	signInThrough(connection?: string): void
	/** Leave the page for the issuer, and come back signed out. */
	signOutThrough(): void
	terminal(code: string): Promise<TerminalRequest | 'gone'>
	answerTerminal(code: string, to: 'approve' | 'deny'): Promise<'done' | 'gone'>
}

const json = (v: unknown): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v) })

/** What `POST /session` answers beside 403 for somebody roster binds no role of Loft's (`session.NoRole`). */
const noRole = "no role of loft's at roster"

/** And for somebody whose right password is half a sign-in at roster (`session.SecondFactor`). */
const secondFactor = 'more than a password at roster'

/** The server's own: `server/session`, `server/sso` and `server/clilogin`. */
const http: SessionSource = {
	async who() {
		const res = await fetch('/session')
		if (res.status === 401) return 'out'
		if (!res.ok) throw new Error(`로그인을 읽을 수 없습니다 (${res.status})`)
		return (await res.json()) as Session
	},

	// A server with no `/sso` offers a password.
	async ways() {
		const res = await fetch('/sso')
		if (res.status === 404) return { sso: false, providers: [], password: true }
		if (!res.ok) throw new Error(`로그인 방법을 읽을 수 없습니다 (${res.status})`)
		return (await res.json()) as Ways
	},

	async signIn(login, password) {
		const res = await fetch('/session', json({ login, password }))
		if (res.status === 204) return 'in'
		if (res.status === 401) return 'wrong'
		if (res.status === 503) return 'unavailable'
		const why = res.status === 403 ? (await res.text()).trim() : ''
		if (why === noRole) return 'norole'
		if (why === secondFactor) return 'second-factor'
		return { status: res.status }
	},

	async signOut() {
		await fetch('/session', { method: 'DELETE' })
	},

	signInThrough(connection) {
		const q = new URLSearchParams({ next: location.pathname + location.search })
		if (connection !== undefined) q.set('with', connection)
		location.assign('/oidc/login?' + q.toString())
	},

	// A form, because the browser has to go there -- a session ended here alone
	// is one the issuer signs straight back in -- and a POST from this page,
	// which the browser says is this origin's: the server refuses one from
	// anywhere else.
	signOutThrough() {
		const f = document.createElement('form')
		f.method = 'post'
		f.action = '/oidc/logout'
		document.body.append(f)
		f.submit()
	},

	async terminal(code) {
		const res = await fetch('/cli/logins?code=' + encodeURIComponent(code))
		if (res.status === 404) return 'gone'
		if (!res.ok) throw new Error((await res.text()) || res.statusText)
		return (await res.json()) as TerminalRequest
	},

	async answerTerminal(code, to) {
		const res = await fetch('/cli/logins/' + to, json({ code }))
		if (res.status === 404 || res.status === 409) return 'gone'
		if (!res.ok) throw new Error((await res.text()) || res.statusText)
		return 'done'
	},
}

let source = http

/** Has something else answer about sessions, before the page is drawn: a server in the page itself. */
export function setSessionSource(v: SessionSource): void {
	source = v
}

/** What answers about sessions now. */
export const sessions: SessionSource = {
	who: () => source.who(),
	ways: () => source.ways(),
	signIn: (login, password) => source.signIn(login, password),
	signOut: () => source.signOut(),
	signInThrough: (connection) => source.signInThrough(connection),
	signOutThrough: () => source.signOutThrough(),
	terminal: (code) => source.terminal(code),
	answerTerminal: (code, to) => source.answerTerminal(code, to),
}

type Signed = { session: Session; signOut: () => void }

const SignedCtx = createContext<Signed | undefined>(undefined)

/** Whose everything below is drawn for. */
export function SessionProvider(props: Signed & { children: ReactNode }): ReactNode {
	return <SignedCtx value={{ session: props.session, signOut: props.signOut }}>{props.children}</SignedCtx>
}

/** Who is signed in, and the way out: for any page in the frame. */
export function useSession(): Signed {
	const v = useContext(SignedCtx)
	if (v === undefined) throw new Error('useSession: nobody is signed in here')
	return v
}
