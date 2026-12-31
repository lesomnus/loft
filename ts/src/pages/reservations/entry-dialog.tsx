/**
 * One booking, opened wherever bookings are listed: also from the dashboard and an asset.
 *
 * Other areas import `EntryDialog` from here and by these props, so both stay
 * as they are whatever is behind them.
 *
 * @module
 */

import { useMemo, useState, type ReactNode } from 'react'

import type { Asset } from '../../../gen/loft/asset_pb.js'
import type { TimelineEntry } from '../../../gen/loft/asset_svc_pb.js'
import type { Allocation, Reservation } from '../../../gen/loft/booking_pb.js'
import type { CalendarEntry } from '../../../gen/loft/booking_svc_pb.js'
import { AllocationService, CustodyService, PermissionService, ReservationService, dateOf, fmt, idStr, ref, sameId } from '../../api.js'
import { useAssetsRead } from '../../app/choices.js'
import { loaded, mark } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useAct, useRpc } from '../../rpc.js'
import { outOfUse, reservationWord } from '../../words.js'
import { NewCustody } from '../custody/new-custody.js'
import EntryView, { type Doing, type HistoryLine, type Said } from './dialogs/entry.view.js'
import { called, useResourceNames } from './names.js'
import { booked, goneOf, notesOf, pickupNotes, unusable } from './notes.js'
import NotesView from './notes.view.js'
import { repeatWord } from './repeats.js'

/**
 * A reservation as the calendar answers it, opened: the one dialog it is
 * opened in wherever it is listed -- the calendar, my reservations, the whole
 * list, the requests waiting for a manager, the dashboard, and the bookings of
 * an asset (D45).
 */
export function EntryDialog(props: { e: CalendarEntry; onClose: () => void }): ReactNode {
	const r = props.e.reservation
	if (r === undefined) return null
	return <ReservationDialog e={props.e} r={r} onClose={props.onClose} />
}

/**
 * A reservation, and what may be done with it: with what it waits for, what
 * it takes that is out of use (D42), and what it takes that somebody has out
 * over its time (D53), said before anybody comes for it. What it booked
 * itself that is out of use, it is neither said yes to nor used through
 * (D43), and is not offered to be.
 */
function ReservationDialog(props: { e: CalendarEntry; r: Reservation; onClose: () => void }): ReactNode {
	const { e, r } = props
	const c = useCatalog()
	const act = useAct()
	const names = useResourceNames()
	const mine = sameId(r.party?.id, c.me.party?.id) || sameId(r.requestedBy, c.me.holder?.id)
	// Its own to a member, and anybody's to who runs or audits the register:
	// nobody else is offered it, and the server says no to them (D45).
	const reads = mine || c.may(PermissionService.method.readEveryReservation)
	const history = useRpc(ReservationService.method.timeline, reads ? { ref: ref(r.id) } : null)
	const [pickup, setPickup] = useState(false)
	if (pickup) return <PickUp e={e} r={r} onClose={props.onClose} />

	// Somebody else's reservation: whoever may act on others' (D89).
	const acts = mine || c.may(PermissionService.method.actOnOthersBookings)
	const begins = dateOf(r.dateStart)?.getTime() ?? 0
	const isSpace = e.resourceIds.every((x) => c.space(x) !== undefined)
	const gone = booked(e.outOfUse.map(goneOf), e.resourceIds)
	const usable = gone.length === 0
	// An item out of use is left out of a pickup, which goes on without it;
	// a kit or a group out of use is not picked up.
	const pickable = !gone.some((v) => v.kind !== 'item')

	const doing = (when: boolean, m: typeof ReservationService.method.cancel, ok: string, series = false): Doing | undefined =>
		when ? async () => (await act(m, { ref: ref(r.id), series }, { ok })) !== undefined : undefined
	const m = ReservationService.method
	const cancels = ['held', 'requested', 'confirmed'].includes(r.status) && acts
	return (
		<EntryView
			name={r.name}
			state={mark(reservationWord, r.status)}
			when={`${fmt(r.dateStart)} – ${fmt(r.dateEnd)}`}
			what={called(names, e.resourceIds)}
			who={c.called(r.party?.id)}
			repeat={r.rrule === '' ? undefined : repeatWord(r.rrule)}
			held={r.status === 'held' && r.dateExpired !== undefined ? fmt(r.dateExpired, 'time') : undefined}
			notes={notesOf(e, c.may(CustodyService.method.add))}
			unusable={unusable(r.status, gone)}
			history={reads ? loaded(history, (d) => underCauses(d.entries)) : undefined}
			onConfirm={doing(r.status === 'held' && acts && usable, m.confirm, '확정했습니다.')}
			onReject={doing(r.status === 'requested' && c.may(m.approve), m.reject, '거절했습니다.')}
			onApprove={doing(r.status === 'requested' && c.may(m.approve) && usable, m.approve, '승인했습니다.')}
			onCheckIn={doing(r.status === 'confirmed' && isSpace && acts && Date.now() >= begins - 30 * 60_000 && usable, m.checkIn, '체크인했습니다.')}
			onPickup={r.status === 'confirmed' && !isSpace && c.may(m.pickup) && pickable ? () => setPickup(true) : undefined}
			onComplete={doing(['confirmed', 'in_use'].includes(r.status) && isSpace && acts, m.complete, '종료했습니다.')}
			onCancel={doing(cancels, m.cancel, '취소했습니다.')}
			onCancelSeries={doing(cancels && r.seriesId.length > 0, m.cancel, '이후 반복을 모두 취소했습니다.', true)}
			onClose={props.onClose}
		/>
	)
}

/**
 * A history's entries, each by itself but for what one operation over many
 * things did, one after another, which goes under the operation: a change to
 * a kit, by what it says. An entry the operation says no more than -- a series
 * cancelled from one of it on, of each -- is by itself.
 */
function underCauses(es: TimelineEntry[]): HistoryLine[] {
	const out: (HistoryLine & { by: string })[] = []
	for (const e of es) {
		const by = e.cause === '' ? '' : idStr(e.causeId)
		const said: Said = { id: idStr(e.rowId), what: e.summary, why: e.reason || undefined }
		const last = out.at(-1)
		if (by !== '' && last?.by === by) last.said.push(said)
		else out.push({ id: said.id, by, when: fmt(e.dateStart), who: e.actor, cause: e.cause || undefined, said: [said] })
	}
	return out
}

/**
 * Equipment is picked up as a loan due back when the reservation ends: what
 * it holds is handed out, a kit's members with it, and what it waits for is
 * said there too -- a kit's member it does not hold does not go out with it,
 * and neither does one it takes that is out of use, held or waited for, nor
 * what somebody has out (D53). Of a pool, as many of its units as it holds,
 * free until it ends, are put in, and any of the others free then may be
 * picked instead (D46).
 */
function PickUp(props: { e: CalendarEntry; r: Reservation; onClose: () => void }): ReactNode {
	const { e, r } = props
	const c = useCatalog()
	const held = useRpc(AllocationService.method.list, { filters: [{ refId: r.id }], size: 200 })
	const offer = useRpc(ReservationService.method.pickup, { ref: ref(r.id) })
	const ids = useMemo(() => (held.data === undefined ? undefined : holds(e.resourceIds, held.data.items)), [held.data, e.resourceIds])
	const waited = useMemo(() => (held.data === undefined ? [] : waitsFor(held.data.items)), [held.data])
	// What it is offered of its pools, or nothing when that could not be read.
	const offered = offer.state === 'error' ? [] : offer.data?.pools
	const units = useMemo(() => (offered ?? []).flatMap((p) => [p.poolId, ...p.offered, ...p.others]), [offered])
	const assets = useAssetsRead([...(ids ?? []), ...waited, ...units])
	if (ids === undefined || offered === undefined || assets === undefined) return null

	const of = (vs: Uint8Array[]) => vs.map((id) => assets.get(idStr(id))).filter((a): a is Asset => a !== undefined)
	const items = of(ids).filter((a) => a.kind === 'item')
	const gone = [...items, ...of(waited).filter((a) => a.kind === 'item')].filter((a) => outOfUse.includes(a.status))
	const pools = offered
		.map((p) => ({ pool: assets.get(idStr(p.poolId)), units: p.units, offered: of(p.offered), others: of(p.others) }))
		.filter((p) => p.pool !== undefined && p.offered.length + p.others.length > 0)
	const notes = pickupNotes(e, gone, c.may(CustodyService.method.add))
	return (
		<NewCustody
			assets={[...items.filter((a) => !outOfUse.includes(a.status) && a.custodian === undefined), ...pools.flatMap((p) => p.offered)]}
			choices={pools.map((p) => ({
				label: `${p.pool?.name ?? ''}에서 ${p.units}개`,
				hint:
					p.offered.length < p.units
						? `지금 건넬 수 있는 것은 ${p.offered.length}개입니다. 나머지는 누가 가지고 있거나 그때 다른 예약·정비가 잡고 있습니다`
						: '다른 것으로 바꾸려면 상자를 고르세요. 고른 것은 이 예약이 끝날 때까지 이 예약의 것입니다',
				assets: [...p.offered, ...p.others],
			}))}
			party={idStr(r.party?.id)}
			reservation={r.id}
			due={dateOf(r.dateEnd)}
			note={notes.length > 0 ? <NotesView notes={notes} /> : undefined}
			onClose={props.onClose}
		/>
	)
}

/**
 * What a reservation holds, in order: what it booked, and then the members
 * its kits took with it -- an allocation of each (design 4) -- but for what
 * it waits for, a member its kit was given that something else holds then,
 * which is not its own until it is free.
 */
function holds(booked: Uint8Array[], allocations: Allocation[]): Uint8Array[] {
	const out = new Map<string, Uint8Array>()
	for (const id of [...booked, ...allocations.filter((a) => a.kind !== 'waiting').map((a) => a.resource?.id)]) {
		if (id !== undefined && !out.has(idStr(id))) out.set(idStr(id), id)
	}
	return [...out.values()]
}

/** What a reservation waits for, of the members its kits take with it. */
function waitsFor(allocations: Allocation[]): Uint8Array[] {
	return allocations.filter((a) => a.kind === 'waiting').flatMap((a) => (a.resource?.id === undefined ? [] : [a.resource.id]))
}
