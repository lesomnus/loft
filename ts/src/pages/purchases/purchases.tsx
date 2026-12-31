import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

import type { Purchase } from '../../../gen/loft/work_pb.js'
import { PurchaseLineService, PurchaseService, amountIn, amountStep, fmt, idBytes, idStr, money, place, ref, unitOf } from '../../api.js'
import { useModelOptions, usePartyOptions, useSpaceOptions } from '../../app/choices.js'
import { useAddress } from '../../app/hooks.js'
import { loaded, mark } from '../../app/view.js'
import { modelName, useCatalog } from '../../catalog.js'
import { useAct, useRpc } from '../../rpc.js'
import { purchaseWord } from '../../words.js'
import NewPurchaseView from './dialogs/new-purchase.view.js'
import PurchaseView from './dialogs/purchase.view.js'
import ReceiveView from './dialogs/receive.view.js'
import PurchasesView from './purchases.view.js'

export function Purchases(): ReactNode {
	const c = useCatalog()
	const at = useAddress()
	const [order, setOrder] = useState<'newest' | 'oldest'>('newest')
	const list = useRpc(PurchaseService.method.list, { size: 500, reverse: order === 'oldest' })
	const [adding, setAdding] = useState(false)
	// The one that is open is in the address, which its row links to.
	const id = at.id('open')
	const open = id === '' ? undefined : list.data?.items.find((p) => idStr(p.id) === id)

	return (
		<>
			<PurchasesView
				purchases={loaded(list, (d) =>
					d.items.map((p) => ({
						id: idStr(p.id),
						name: p.name,
						reference: p.reference,
						vendor: c.called(p.vendor?.id),
						ordered: fmt(p.dateOrdered, 'date'),
						total: money(p.total, p.currency),
						state: mark(purchaseWord, p.status),
					})),
				)}
				busy={list.state === 'pending'}
				order={order}
				onOrder={setOrder}
				onAdd={() => setAdding(true)}
			/>
			{adding && <NewPurchase onClose={() => setAdding(false)} />}
			{open !== undefined && <PurchaseDialog key={id} p={open} onClose={() => at.set({ open: '' })} />}
		</>
	)
}

function NewPurchase(props: { onClose: () => void }): ReactNode {
	const act = useAct()
	const vendors = usePartyOptions(['vendor'])
	const models = useModelOptions()
	// A new purchase is priced in the workspace's currency, in its minor unit:
	// the one it had as this was opened, which the amounts are typed in.
	const [currency] = useState(place.currency)
	return (
		<NewPurchaseView
			vendors={vendors}
			models={models}
			unit={unitOf(currency)}
			step={amountStep(currency)}
			total={(lines) =>
				money(
					lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(amountIn(l.unitCost, currency) ?? 0n), 0),
					currency,
				)
			}
			onClose={props.onClose}
			onSubmit={async (v) =>
				(await act(
					PurchaseService.method.add,
					{
						name: v.name,
						reference: v.reference,
						vendor: v.vendor === '' ? undefined : ref(idBytes(v.vendor)),
						// The workspace may have changed its own since.
						currency,
						lines: v.lines.map((l) => ({
							model: l.model === '' ? undefined : ref(idBytes(l.model)),
							desc: l.desc,
							quantity: BigInt(l.quantity || '0'),
							unitCost: amountIn(l.unitCost, currency) ?? 0n,
							receiveAs: l.receiveAs,
						})),
					},
					{ ok: '등록했습니다.' },
				)) !== undefined
			}
		/>
	)
}

function PurchaseDialog(props: { p: Purchase; onClose: () => void }): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const go = useNavigate()
	const spaces = useSpaceOptions()
	const p = props.p
	const lines = useRpc(PurchaseLineService.method.list, { filters: [{ purchase: ref(p.id) }], size: 200 })
	const [receiving, setReceiving] = useState(false)

	if (receiving) {
		return (
			<ReceiveView
				spaces={spaces}
				onClose={props.onClose}
				onSubmit={async (v) => {
					const r = await act(PurchaseService.method.receive, { ref: ref(p.id), into: ref(idBytes(v.into)), tagPrefix: v.prefix }, { ok: '입고했습니다.' })
					if (r === undefined) return false
					if (r.assets.length > 0) go(`/assets?q=${encodeURIComponent(v.prefix)}`)
					return true
				}}
			/>
		)
	}
	return (
		<PurchaseView
			name={p.name}
			state={mark(purchaseWord, p.status)}
			facts={[
				{ label: '업체', value: c.called(p.vendor?.id) || '-' },
				{ label: '주문 번호', value: p.reference || '-' },
				{ label: '주문일', value: fmt(p.dateOrdered, 'date') },
				{ label: '입고일', value: fmt(p.dateReceived, 'date') },
				{ label: '합계', value: money(p.total, p.currency) },
			]}
			lines={loaded(lines, (d) =>
				d.items.map((l) => ({
					id: idStr(l.id),
					what: modelName(c.model(l.model?.id)) || l.desc,
					quantity: String(l.quantity),
					cost: money(l.unitCost, p.currency),
					as: l.receiveAs === 'stock' ? '재고' : '자산',
					received: String(l.receivedQuantity),
				})),
			)}
			onReceive={p.status === 'ordered' && c.may(PurchaseService.method.receive) ? () => setReceiving(true) : undefined}
			onClose={props.onClose}
		/>
	)
}
