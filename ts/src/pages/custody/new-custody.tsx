/**
 * Handing things over: also from an asset, and a pickup of a reservation.
 *
 * Other areas import it from here and by these props, so both stay as they are.
 *
 * @module
 */

import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

import type { Asset } from '../../../gen/loft/asset_pb.js'
import { BookableService, CustodyService, StockService, fmt, fromInput, idBytes, idStr, localInput, minute, op, ref, sameId, ts } from '../../api.js'
import { useAssetSearch, useAssets, usePartyOptions } from '../../app/choices.js'
import { useCatalog } from '../../catalog.js'
import { useAct, useRpc } from '../../rpc.js'
import NewCustodyView from './dialogs/new-custody.view.js'

/**
 * What a hand-over may pick among: of a pickup, a pool's units free for the
 * reservation, as many as it holds put in to begin with (D46).
 */
export type Choice = { label: string; hint?: string; assets: Asset[] }

/**
 * Handing things over: assets one by one, and quantities out of stock. `note`
 * is what the one handing them over is to know first -- of a pickup, what the
 * reservation does not hold, or holds and may not hand over. `due` makes it a
 * loan due back then, as a pickup is: when its reservation ends. `choices` is
 * what may be picked instead of what it begins with, by ticking.
 */
export function NewCustody(props: {
	assets: Asset[]
	party?: string
	reservation?: Uint8Array
	due?: Date
	note?: ReactNode
	choices?: Choice[]
	onClose: () => void
}): ReactNode {
	const act = useAct()
	const go = useNavigate()
	// One for as long as the form is there, so that a retry hands over once.
	const [key] = useState(op)
	const [picked, setPicked] = useState(() => props.assets.map((a) => idStr(a.id)))
	const [until, setUntil] = useState(props.due)
	const parties = usePartyOptions(['person', 'team'])
	const search = useAssetSearch({ kind: 'item', exclude: picked.map(idBytes) })
	const stocks = useRpc(StockService.method.list, { size: 500 })

	// What the form was opened with is known; what was found since is read.
	const given = new Map([...props.assets, ...(props.choices ?? []).flatMap((c) => c.assets)].map((a) => [idStr(a.id), a]))
	const read = useAssets(picked.filter((id) => !given.has(id)).map(idBytes))
	const assets = picked.map((id) => {
		const a = given.get(id) ?? read.get(id)
		return {
			id,
			name: a === undefined ? (search.options.find((o) => o.value === id)?.label ?? '…') : `${a.tag} ${a.name}`,
			held: a?.custodian !== undefined,
		}
	})
	const booked = useBooked(picked, until, props.reservation)

	return (
		<NewCustodyView
			party={props.party ?? ''}
			parties={parties}
			due={localInput(props.due)}
			note={props.note}
			choices={(props.choices ?? []).map((c) => ({ label: c.label, hint: c.hint, options: c.assets.map((a) => ({ value: idStr(a.id), label: `${a.tag} ${a.name}` })) }))}
			assets={assets}
			onAssets={setPicked}
			search={{ ...search, options: search.options.filter((o) => !picked.includes(o.value)) }}
			booked={booked.map((b) => ({
				id: `${idStr(b.resourceId)}-${idStr(b.refId)}`,
				text: `${assets.find((a) => a.id === idStr(b.resourceId))?.name ?? ''}: '${b.label}' ${fmt(b.dateStart)} – ${fmt(b.dateEnd, 'time')}`,
			}))}
			onUntil={(v) => setUntil(v === '' ? undefined : fromInput(v))}
			stocks={(stocks.data?.items ?? []).map((s) => ({ value: idStr(s.id), name: s.name, label: `${s.name} (${s.quantity}${s.unit})` }))}
			onClose={props.onClose}
			onSubmit={async (v) => {
				const made = await act(
					CustodyService.method.add,
					{
						party: ref(idBytes(v.party)),
						kind: v.kind,
						dateDue: v.due === '' ? undefined : ts(fromInput(v.due)),
						desc: v.desc,
						reservationId: props.reservation,
						op: key,
						lines: [...picked.map((id) => ({ asset: ref(idBytes(id)) })), ...v.stocks.map((s) => ({ stock: ref(idBytes(s.id)), quantity: BigInt(s.quantity) }))],
					},
					{ ok: '건넸습니다. 받은 사람에게 인수 확인 알림이 갑니다.' },
				)
				if (made === undefined) return false
				go(`/custody/${idStr(made.id)}`)
				return true
			}}
		/>
	)
}

/** The longest a calendar of what is taken is read over at once. */
const quarter = 91 * 86400_000

/**
 * What is booked of what is about to be handed over over the time it would be
 * out (D53): until a loan is due back, and the buffer after it; of an issue,
 * which is out until it is returned, the next three months. It is handed out
 * all the same, and each of those reservations keeps its time, says it is
 * out, and is told -- whoever booked it, and whoever runs the reservations.
 * Of a pickup, its own reservation is none of it.
 */
function useBooked(assets: string[], due: Date | undefined, reservation: Uint8Array | undefined) {
	const c = useCatalog()
	const from = minute()
	const ids = assets.map(idBytes)
	const buffer = Math.max(0, ...ids.map((id) => c.bookable(id)?.bufferAfter ?? 0))
	const to = due === undefined ? new Date(from.getTime() + quarter) : new Date(Math.min(due.getTime() + buffer * 60_000, from.getTime() + quarter))
	const none = ids.length === 0 || to <= from
	const busy = useRpc(BookableService.method.availability, none ? null : { resources: ids.map(ref), dateFrom: ts(from), dateTo: ts(to) })
	if (none) return []
	return (busy.data?.busy ?? []).filter(
		(b) => (b.kind === 'reservation' || b.kind === 'override') && (reservation === undefined || !sameId(b.refId, reservation)) && assets.includes(idStr(b.resourceId)),
	)
}
