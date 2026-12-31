/**
 * A terminal asking to be signed in as this member: `loft auth login` printed
 * this page's address with a code, and the person approves it here, signed in
 * (`server/clilogin`).
 *
 * @module
 */

import { useEffect, useState, type ReactNode } from 'react'

import { fmt } from '../../api.js'
import { sessions, type Session, type TerminalRequest } from '../../session.js'
import TerminalView, { type TerminalState } from './terminal.view.js'

function failed(err: unknown): TerminalState {
	return { at: 'failed', why: err instanceof Error ? err.message : String(err) }
}

function asking(v: TerminalRequest): TerminalState {
	return { at: 'asking', asked: { code: v.code, client: v.client, origin: v.origin, when: fmt(new Date(v.created)), allow: v.allow ?? [] } }
}

export function Terminal(props: { session: Session; onSignOut: () => void }): ReactNode {
	const code = new URLSearchParams(location.search).get('code') ?? ''
	const [state, setState] = useState<TerminalState>({ at: 'loading' })
	const [answering, setAnswering] = useState<'approve' | 'deny'>()

	useEffect(() => {
		let gone = false
		sessions.terminal(code).then(
			(v) => {
				if (!gone) setState(v === 'gone' ? { at: 'gone' } : asking(v))
			},
			(err) => {
				if (!gone) setState(failed(err))
			},
		)
		return () => {
			gone = true
		}
	}, [code])

	const answer = async (to: 'approve' | 'deny'): Promise<void> => {
		setAnswering(to)
		try {
			const v = await sessions.answerTerminal(code, to)
			setState({ at: v === 'gone' ? 'gone' : to === 'approve' ? 'approved' : 'denied' })
		} catch (err) {
			setState(failed(err))
		} finally {
			setAnswering(undefined)
		}
	}

	return <TerminalView login={props.session.login} state={state} answering={answering} onAnswer={(to) => void answer(to)} onSignOut={props.onSignOut} />
}
