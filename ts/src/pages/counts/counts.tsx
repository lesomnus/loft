import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

import { InventoryCountService, fmt, idBytes, idStr, ref } from '../../api.js'
import { useSpaceOptions } from '../../app/choices.js'
import { usePages } from '../../app/hooks.js'
import { loaded, mark } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useAct, useRpc } from '../../rpc.js'
import { countWord } from '../../words.js'
import CountsView from './counts.view.js'
import NewCountView from './dialogs/new-count.view.js'

export function Counts(): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const go = useNavigate()
	const spaces = useSpaceOptions()
	const [order, setOrder] = useState<'newest' | 'oldest'>('newest')
	const [adding, setAdding] = useState(false)
	const list = useRpc(InventoryCountService.method.list, { size: 200, reverse: order === 'oldest' })
	const { rows, ...pages } = usePages(list.data?.items ?? [])

	return (
		<>
			<CountsView
				counts={loaded(list, () =>
					rows.map((x) => ({
						id: idStr(x.id),
						name: x.name,
						where: c.path(x.scope?.id),
						started: fmt(x.dateStarted, 'date'),
						selfService: x.selfService,
						state: mark(countWord, x.status),
					})),
				)}
				busy={list.state === 'pending'}
				order={order}
				onOrder={setOrder}
				{...pages}
				onAdd={c.may(InventoryCountService.method.add) ? () => setAdding(true) : undefined}
			/>
			{adding && (
				<NewCountView
					spaces={spaces}
					onClose={() => setAdding(false)}
					onSubmit={async (v) => {
						const made = await act(InventoryCountService.method.add, { scope: ref(idBytes(v.scope)), name: v.name, selfService: v.selfService }, { ok: '시작했습니다.' })
						if (made === undefined) return false
						go(`/counts/${idStr(made.id)}`)
						return true
					}}
				/>
			)}
		</>
	)
}
