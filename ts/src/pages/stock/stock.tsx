import { useState, type ReactNode } from 'react'

import type { Stock } from '../../../gen/loft/stock_pb.js'
import { StockMovementService, StockService, fmt, idBytes, idStr, op, ref } from '../../api.js'
import { useModelOptions, useSpaceOptions } from '../../app/choices.js'
import { loaded } from '../../app/view.js'
import { modelName, useCatalog } from '../../catalog.js'
import { useAct, useRpc } from '../../rpc.js'
import { movementWord } from '../../words.js'
import ChangeView, { type ChangeMode } from './dialogs/change.view.js'
import HistoryView from './dialogs/history.view.js'
import NewStockView from './dialogs/new-stock.view.js'
import StockView, { type Mode } from './stock.view.js'

export function Stocks(): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const list = useRpc(StockService.method.list, { size: 500 })
	const models = useModelOptions()
	const spaces = useSpaceOptions()
	const [adding, setAdding] = useState(false)
	const [open, setOpen] = useState<{ s: Stock; mode: Mode }>()
	const close = () => setOpen(undefined)

	// Using some and reading what happened are everybody's.
	const modes: Mode[] = [
		'consume',
		...(['receive', 'adjust', 'transfer', 'convert'] as const).filter((m) => c.may(StockService.method[m])),
		'history',
	]

	return (
		<>
			<StockView
				stocks={loaded(list, (d) =>
					d.items.map((s) => ({
						id: idStr(s.id),
						name: s.name,
						model: modelName(c.model(s.model?.id)),
						where: c.path(s.space?.id),
						quantity: `${s.quantity} ${s.unit}`,
						threshold: s.threshold > 0n ? String(s.threshold) : '',
						low: s.threshold > 0n && s.quantity <= s.threshold,
					})),
				)}
				modes={modes}
				onOpen={(id, mode) => {
					const s = list.data?.items.find((x) => idStr(x.id) === id)
					if (s !== undefined) setOpen({ s, mode })
				}}
				onAdd={c.may(StockService.method.add) ? () => setAdding(true) : undefined}
			/>
			{adding && (
				<NewStockView
					models={models}
					spaces={spaces}
					onClose={() => setAdding(false)}
					onSubmit={async (v) =>
						(await act(
							StockService.method.add,
							{
								model: ref(idBytes(v.model)),
								space: ref(idBytes(v.space)),
								quantity: BigInt(v.quantity || '0'),
								threshold: BigInt(v.threshold || '0'),
								unit: v.unit,
								name: v.name,
							},
							{ ok: '만들었습니다.' },
						)) !== undefined
					}
				/>
			)}
			{open !== undefined && open.mode === 'history' && <History s={open.s} onClose={close} />}
			{open !== undefined && open.mode !== 'history' && <Change s={open.s} mode={open.mode} onClose={close} />}
		</>
	)
}

function Change(props: { s: Stock; mode: ChangeMode; onClose: () => void }): ReactNode {
	const act = useAct()
	const spaces = useSpaceOptions()
	// One for as long as it is open, so that what is sent twice is done once.
	const [key] = useState(op)
	const s = props.s
	return (
		<ChangeView
			mode={props.mode}
			name={s.name}
			left={`${s.quantity}${s.unit}`}
			spaces={spaces}
			onClose={props.onClose}
			onSubmit={async (v) => {
				const quantity = BigInt(v.quantity || '0')
				const r = { ref: ref(s.id), quantity, reason: v.reason, op: key }
				switch (props.mode) {
					case 'receive':
						return (await act(StockService.method.receive, r, { ok: '입고했습니다.' })) !== undefined
					case 'consume':
						return (await act(StockService.method.consume, r, { ok: '사용 처리했습니다.' })) !== undefined
					case 'adjust':
						return (await act(StockService.method.adjust, r, { ok: '조정했습니다.' })) !== undefined
					case 'transfer':
						return (await act(StockService.method.transfer, { ...r, to: ref(idBytes(v.to)) }, { ok: '옮겼습니다.' })) !== undefined
					case 'convert':
						return (await act(StockService.method.convert, { ref: ref(s.id), quantity, tagPrefix: v.prefix, op: key }, { ok: '자산으로 등록했습니다.' })) !== undefined
				}
			}}
		/>
	)
}

/**
 * What happened to a stock, newest first or in the order it happened. Either
 * way is the list read by the server, which walks the same index from either
 * end, so the oldest are the oldest there are and not the oldest of the newest
 * page.
 */
function History(props: { s: Stock; onClose: () => void }): ReactNode {
	const [order, setOrder] = useState<'newest' | 'oldest'>('newest')
	const ms = useRpc(StockMovementService.method.list, { filters: [{ stock: ref(props.s.id) }], size: 200, reverse: order === 'oldest' })
	return (
		<HistoryView
			name={props.s.name}
			order={order}
			onOrder={setOrder}
			busy={ms.state === 'pending'}
			movements={loaded(ms, (d) =>
				d.items.map((m) => ({
					id: idStr(m.id),
					when: fmt(m.dateOccurred),
					what: movementWord[m.reason] ?? m.reason,
					change: m.delta > 0n ? `+${m.delta}` : String(m.delta),
					out: m.delta < 0n,
					balance: String(m.balance),
				})),
			)}
			onClose={props.onClose}
		/>
	)
}
