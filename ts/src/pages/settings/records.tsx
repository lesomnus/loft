import type { ReactNode } from 'react'

import { AuditService, EventService, fmt, idStr } from '../../api.js'
import { loaded } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useRpc } from '../../rpc.js'
import { useCursor } from './cursor.js'
import AuditView from './tabs/audit.view.js'
import EventsView from './tabs/events.view.js'

export function Events(): ReactNode {
	const at = useCursor()
	const q = useRpc(EventService.method.recent, { size: 200, after: at.after })
	const next = q.data?.next ?? ''
	return (
		<EventsView
			events={loaded(q, (d) => d.items.map((e) => ({ id: idStr(e.id), when: fmt(e.dateOccurred), kind: e.kind, what: e.desc, why: e.reason })))}
			busy={q.state === 'pending'}
			page={at.page}
			more={next !== ''}
			onPage={(p) => at.goTo(p, next)}
		/>
	)
}

export function Audit(): ReactNode {
	const c = useCatalog()
	const at = useCursor()
	const q = useRpc(AuditService.method.recent, { size: 200, after: at.after })
	const next = q.data?.next ?? ''
	const who = (id: Uint8Array): string =>
		id.every((b) => b === 0) ? '시스템' : c.called(c.parties.find((p) => p.holder !== undefined && idStr(p.holder.id) === idStr(id))?.id) || idStr(id).slice(0, 8)
	return (
		<AuditView
			writes={loaded(q, (d) => d.items.map((a) => ({ id: idStr(a.id), when: fmt(a.dateCreated), who: who(a.actorId), action: a.action.replace('/loft.', '') })))}
			busy={q.state === 'pending'}
			page={at.page}
			more={next !== ''}
			onPage={(p) => at.goTo(p, next)}
		/>
	)
}
