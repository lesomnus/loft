import { useState, type ReactNode } from 'react'

import { CustodyService, dateOf, fmt, idStr } from '../../api.js'
import { useAddress, usePages } from '../../app/hooks.js'
import { loaded } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useRpc } from '../../rpc.js'
import { custodyKindWord } from '../../words.js'
import CustodiesView from './custodies.view.js'
import { NewCustody } from './new-custody.js'
import { isLate, stateOf } from './state.js'

export function Custodies(): ReactNode {
	const c = useCatalog()
	const at = useAddress()
	// What is out, unless the address says otherwise.
	const status = at.get('status') || 'open'
	const overdue = at.get('overdue') === '1'
	const [adding, setAdding] = useState(false)
	const list = useRpc(CustodyService.method.list, { filters: status === 'all' ? [] : [{ status }], size: 500 })

	const found = (list.data?.items ?? [])
		.filter((x) => !overdue || isLate(x))
		.sort((a, b) => (dateOf(b.dateIssued)?.getTime() ?? 0) - (dateOf(a.dateIssued)?.getTime() ?? 0))
	const { rows, ...pages } = usePages(found)

	return (
		<>
			<CustodiesView
				custodies={loaded(list, () =>
					rows.map((x) => ({
						id: idStr(x.id),
						who: c.called(x.party?.id) || '-',
						kind: custodyKindWord[x.kind] ?? x.kind,
						issued: fmt(x.dateIssued, 'date'),
						due: x.dateDue === undefined ? undefined : fmt(x.dateDue),
						late: isLate(x),
						acknowledged: x.dateAcknowledged === undefined ? undefined : fmt(x.dateAcknowledged, 'date'),
						state: stateOf(x),
						desc: x.desc,
					})),
				)}
				busy={list.state === 'pending'}
				status={status}
				onStatus={(v) => at.set({ status: v === 'open' ? '' : v })}
				overdue={overdue}
				onOverdue={(v) => at.set({ overdue: v ? '1' : '' })}
				{...pages}
				onAdd={c.may(CustodyService.method.add) ? () => setAdding(true) : undefined}
			/>
			{adding && <NewCustody assets={[]} onClose={() => setAdding(false)} />}
		</>
	)
}
