/**
 * A closed workspace (D29, D83): nobody uses it, its owner neither, and what
 * becomes of it -- restored, taken out, destroyed -- is the deployment's
 * operator's, whom everybody in it is told to ask. Every call into it is
 * refused, so what it says is what `GET /session` tells the page of the
 * workspace (D85): when it was closed and what goes when.
 *
 * @module
 */

import type { ReactNode } from 'react'

import { fmt } from '../../api.js'
import type { Session } from '../../session.js'
import ClosedView from './closed.view.js'

export function Closed(props: { session: Session; onSignOut: () => void }): ReactNode {
	const ws = props.session.workspace
	const on = (v?: string): string => (v === undefined ? '' : fmt(new Date(v), 'date'))
	return <ClosedView workspace={ws.name || ws.alias} closed={on(ws.closed)} destroyed={on(ws.destroy)} onSignOut={props.onSignOut} />
}
