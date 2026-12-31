import { useState, type ReactNode } from 'react'

import type { CalendarEntry } from '../../../gen/loft/booking_svc_pb.js'
import type { Bookable } from '../../../gen/loft/booking_pb.js'
import { BookableService, CustodyService, PermissionService, ReservationService, at, dateInput, dateOf, fmt, fmtWith, fromInput, idBytes, idStr, localInput, minute, op, ref, sameId, shift, ts, wall } from '../../api.js'
import { useAssets, usePartyOptions } from '../../app/choices.js'
import { useAddress } from '../../app/hooks.js'
import { loaded, mark } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { Live, useAct, useRpc } from '../../rpc.js'
import { endless, markWord, outOfUse, reservationWord, statusWord } from '../../words.js'
import NewReservationView, { type NewReservationViewProps } from './dialogs/new-reservation.view.js'
import { EntryDialog } from './entry-dialog.js'
import { called, useResourceNames } from './names.js'
import { booked, goneOf, notesOf, unusable } from './notes.js'
import { repeats } from './repeats.js'
import ReservationsView from './reservations.view.js'
import ApprovalsView from './tabs/approvals.view.js'
import BookingsView from './tabs/bookings.view.js'
import CalendarView from './tabs/calendar.view.js'
import type { CalendarBooking, CalendarBusy, CalendarDay } from './week-calendar.js'

const day = 86400_000

type Draft = NewReservationViewProps['draft']

/** An hour from `from`, as a new booking is first written. */
function hourFrom(from: Date, resource: string): Draft {
	return { resource, from: localInput(from), to: localInput(new Date(from.getTime() + 3600_000)) }
}

/** The next hour on the workspace's clock. */
function nextHour(): Date {
	const w = wall(new Date())
	return at(w.y, w.m, w.d, w.h + 1)
}

export function Reservations(): ReactNode {
	const c = useCatalog()
	const address = useAddress()
	const [draft, setDraft] = useState<Draft>()
	// Every reservation made, decided or ended writes the bookables it takes
	// first (`schedule_version`), so the page follows those: the one it is
	// showing, or every one there is to book.
	const one = address.id('resource')
	const shown = one !== '' ? [c.bookables.find((b) => idStr(b.asset?.id) === one)?.id] : c.bookables.filter((b) => b.enabled).map((b) => b.id)
	const tabs = [
		{ id: 'calendar', label: '캘린더' },
		{ id: 'mine', label: '내 예약' },
		...(c.may(ReservationService.method.approve)
			? [
					{ id: 'approve', label: '승인' },
					{ id: 'all', label: '전체 목록' },
				]
			: []),
	]
	const tab = tabs.find((t) => t.id === address.get('tab'))?.id ?? 'calendar'
	return (
		<Live watch={BookableService.method.watch} ids={shown} max={32}>
			<ReservationsView tabs={tabs} tab={tab} onTab={(id) => address.set({ tab: id })} onAdd={() => setDraft(hourFrom(nextHour(), one))}>
				{tab === 'calendar' && <Calendar resource={one} onResource={(id) => address.set({ resource: id })} onDraft={setDraft} />}
				{tab === 'mine' && <Bookings key="mine" mine />}
				{tab === 'approve' && <Approvals />}
				{tab === 'all' && <Bookings key="all" />}
			</ReservationsView>
			{draft !== undefined && <NewReservation draft={draft} onClose={() => setDraft(undefined)} />}
		</Live>
	)
}

/** The Monday of `d`'s week, at midnight on the workspace's wall. */
function monday(d: Date): Date {
	const w = wall(d)
	return at(w.y, w.m, w.d - ((w.wd + 6) % 7))
}

/** The part of a span that is in the day beginning at `d`, in minutes of it, or nothing. */
function within(from: Date, to: Date, d: Date): { from: number; to: number } | undefined {
	const next = shift(d, 1)
	if (to <= d || from >= next) return undefined
	const minutes = (t: Date) => {
		const w = wall(t)
		return w.h * 60 + w.mi
	}
	const part = { from: from <= d ? 0 : minutes(from), to: to >= next ? 24 * 60 : minutes(to) }
	return part.to > part.from ? part : undefined
}

/** A part of a day in words. */
function partly(p: { from: number; to: number }): string {
	if (p.from === 0 && p.to === 24 * 60) return '종일'
	const t = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
	return `${t(p.from)}–${t(p.to)}`
}

function Calendar(props: { resource: string; onResource: (id: string) => void; onDraft: (v: Draft) => void }): ReactNode {
	const { resource } = props
	const c = useCatalog()
	const names = useResourceNames()
	const assets = useAssets(c.bookables.map((b) => b.asset?.id))
	const [start, setStart] = useState(() => monday(new Date()))
	const [open, setOpen] = useState<CalendarEntry>()
	const end = shift(start, 7)
	const enabled = c.bookables.filter((b) => b.enabled)
	const resources = resource === '' ? enabled.map((b) => b.asset?.id).filter((v): v is Uint8Array => v !== undefined) : [idBytes(resource)]

	const cal = useRpc(ReservationService.method.calendar, { resources: resources.map(ref), dateFrom: ts(start), dateTo: ts(end) }, { poll: 60_000 })
	const busy = useRpc(BookableService.method.availability, resource === '' ? null : { resources: [ref(idBytes(resource))], dateFrom: ts(start), dateTo: ts(end) })

	const bookingsOf = (d: Date): CalendarBooking[] =>
		(cal.data?.entries ?? []).flatMap((e) => {
			const r = e.reservation
			const [from, to] = [dateOf(r?.dateStart), dateOf(r?.dateEnd)]
			if (r === undefined || from === undefined || to === undefined || ['cancelled', 'rejected', 'expired'].includes(r.status)) return []
			const p = within(from, to, d)
			if (p === undefined) return []
			return [
				{
					...p,
					id: idStr(r.id),
					name: r.name,
					time: `${fmt(from, 'time')}–${fmt(to, 'time')}`,
					what: resource === '' ? called(names, e.resourceIds) : undefined,
					who: e.partyName,
					state: mark(reservationWord, r.status),
					look: lookOf(r.status, sameId(r.party?.id, c.me.party?.id)),
					wrong: markWord(e) || undefined,
				},
			]
		})
	// What else takes the time of the one that is chosen; its reservations are drawn as such.
	const busyOf = (d: Date): CalendarBusy[] =>
		(resource === '' ? [] : (busy.data?.busy ?? [])).flatMap((b): CalendarBusy[] => {
			const [from, to] = [dateOf(b.dateStart), dateOf(b.dateEnd)]
			const p = b.kind === 'reservation' || from === undefined || to === undefined ? undefined : within(from, to, d)
			if (p === undefined) return []
			const part = { ...p, time: partly(p) }
			switch (b.kind) {
				case 'closed':
					return [{ ...part, kind: 'closed', text: '운영 시간 외' }]
				case 'maintenance':
					return [{ ...part, kind: 'other', text: '정비' }]
				case 'waiting':
					return [{ ...part, kind: 'waiting', text: `${assets.get(resource)?.kind === 'group' ? '수량 대기' : '구성품 대기'}: ${b.label}` }]
				case 'custody':
					return [{ ...part, kind: 'out', text: `${b.label}${endless(to) ? ' · 반납 전까지' : ''}` }]
				default:
					return [{ ...part, kind: 'other', text: b.label }]
			}
		})
	const today = dateInput(new Date())
	const days = Array.from({ length: 7 }, (_, i): CalendarDay => {
		const d = shift(start, i)
		return {
			key: dateInput(d),
			short: fmtWith({ weekday: 'short', month: 'numeric', day: 'numeric' }, d),
			name: fmtWith({ weekday: 'long', month: 'long', day: 'numeric' }, d),
			today: dateInput(d) === today,
			bookings: bookingsOf(d),
			busy: busyOf(d),
		}
	})

	return (
		<>
			<CalendarView
				resources={[
					{ value: '', label: '모든 예약 자원' },
					// One that is chosen and may no longer be booked is still said to be what is drawn.
					...c.bookables.filter((b) => b.enabled || idStr(b.asset?.id) === resource).map((b) => ({ value: idStr(b.asset?.id), label: names.get(idStr(b.asset?.id)) ?? '…' })),
				]}
				resource={resource}
				onResource={props.onResource}
				week={`${fmt(start, 'date')} – ${fmt(new Date(end.getTime() - 1), 'date')}`}
				onWeek={(by) => setStart(by === 0 ? monday(new Date()) : shift(start, by * 7))}
				days={loaded(cal, () => days)}
				busy={cal.state === 'pending' || (resource !== '' && busy.state === 'pending')}
				none={enabled.length === 0}
				onOpen={(id) => setOpen(cal.data?.entries.find((e) => idStr(e.reservation?.id) === id))}
				onSlot={(key, m) => {
					// A day alone is from nine, and today from the next hour.
					const w = wall(fromInput(key))
					props.onDraft(hourFrom(m === undefined && key === dateInput(nextHour()) ? nextHour() : at(w.y, w.m, w.d, 0, m ?? 9 * 60), resource))
				}}
			/>
			{open !== undefined && <EntryDialog e={open} onClose={() => setOpen(undefined)} />}
		</>
	)
}

function lookOf(status: string, mine: boolean): CalendarBooking['look'] {
	if (status === 'requested' || status === 'held') return 'waiting'
	if (status === 'in_use') return 'now'
	if (status === 'no_show') return 'missed'
	return mine ? 'mine' : 'others'
}

/** How one is booked, in words, or nothing where nothing is particular. */
function rules(b: Bookable): string | undefined {
	const said = [
		b.approval ? '관리자 승인이 필요한 자원입니다.' : '',
		b.maxMinutes > 0 ? `최대 ${Math.round(b.maxMinutes / 60)}시간.` : '',
		b.bufferAfter > 0 ? `끝난 뒤 ${b.bufferAfter}분 정리 시간.` : '',
		b.horizonDays > 0 ? `${b.horizonDays}일 앞까지 예약할 수 있습니다.` : '',
	]
	return said.filter((v) => v !== '').join(' ') || undefined
}

function NewReservation(props: { draft: Draft; onClose: () => void }): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const names = useResourceNames()
	const parties = usePartyOptions(['person', 'team'])
	const [key] = useState(op)
	const assets = useAssets(c.bookables.map((b) => b.asset?.id))
	return (
		<NewReservationView
			draft={props.draft}
			resources={c.bookables
				.filter((b) => b.enabled)
				.map((b) => {
					const id = idStr(b.asset?.id)
					// What is out of use is not booked anew (D43): said of it where it
					// is picked, and once it is, before the server refuses it.
					const status = assets.get(id)?.status ?? ''
					return { value: id, label: names.get(id) ?? '…', rules: rules(b), gone: outOfUse.includes(status) ? (statusWord[status] ?? status) : undefined }
				})}
			repeats={repeats}
			parties={c.may(PermissionService.method.bookForOthers) ? parties : undefined}
			overrides={c.may(PermissionService.method.bookOverConflicts)}
			onSubmit={async (v) =>
				(await act(ReservationService.method.add, {
					name: v.name || '예약',
					dateStart: ts(fromInput(v.from)),
					dateEnd: ts(fromInput(v.to)),
					items: [{ resource: ref(idBytes(v.resource)) }],
					repeat: v.repeat,
					party: v.party === '' ? undefined : ref(idBytes(v.party)),
					hold: v.hold,
					override: v.override,
					reason: v.reason,
					op: key,
				})) !== undefined
			}
			onClose={props.onClose}
		/>
	)
}

function Bookings(props: { mine?: boolean }): ReactNode {
	const c = useCatalog()
	const names = useResourceNames()
	const [open, setOpen] = useState<CalendarEntry>()
	const now = minute().getTime()
	const cal = useRpc(ReservationService.method.calendar, { dateFrom: ts(new Date(now - 30 * day)), dateTo: ts(new Date(now + 90 * day)), mine: props.mine === true })
	return (
		<>
			<BookingsView
				title={props.mine ? '내 예약 (지난 30일 ~ 앞으로 90일)' : '전체 예약'}
				bookings={loaded(cal, (d) =>
					d.entries.map((e) => ({
						id: idStr(e.reservation?.id),
						when: `${fmt(e.reservation?.dateStart)} – ${fmt(e.reservation?.dateEnd, 'time')}`,
						what: called(names, e.resourceIds),
						name: e.reservation?.name ?? '',
						who: e.partyName || c.called(e.reservation?.party?.id),
						state: mark(reservationWord, e.reservation?.status ?? ''),
						wrong: markWord(e) || undefined,
					})),
				)}
				onOpen={(id) => setOpen(cal.data?.entries.find((e) => idStr(e.reservation?.id) === id))}
			/>
			{open !== undefined && <EntryDialog e={open} onClose={() => setOpen(undefined)} />}
		</>
	)
}

/**
 * Every request a manager has to decide, and what each waits for. The sweep
 * lets go of a request once it has begun, so they are all from now on -- as
 * far ahead as anything may be booked. Each opens as its dialog does
 * elsewhere, with its history (D45).
 */
function Approvals(): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const names = useResourceNames()
	const [open, setOpen] = useState<CalendarEntry>()
	const now = minute().getTime()
	const list = useRpc(ReservationService.method.calendar, { statuses: ['requested'], dateFrom: ts(new Date(now - day)), dateTo: ts(new Date(now + 3650 * day)) })
	return (
		<>
			<ApprovalsView
				requests={loaded(list, (d) =>
					d.entries.map((e) => ({
						id: idStr(e.reservation?.id),
						name: e.reservation?.name ?? '',
						when: `${fmt(e.reservation?.dateStart)} – ${fmt(e.reservation?.dateEnd, 'time')}`,
						what: called(names, e.resourceIds),
						who: e.partyName || c.called(e.reservation?.party?.id),
						notes: notesOf(e, c.may(CustodyService.method.add)),
						// What it booked that is out of use, which it is not approved with (D43).
						unusable: unusable('requested', booked(e.outOfUse.map(goneOf), e.resourceIds)),
					})),
				)}
				onOpen={(id) => setOpen(list.data?.entries.find((e) => idStr(e.reservation?.id) === id))}
				onApprove={async (id) => void (await act(ReservationService.method.approve, { ref: ref(idBytes(id)) }, { ok: '승인했습니다.' }))}
				onReject={async (id) => void (await act(ReservationService.method.reject, { ref: ref(idBytes(id)) }, { ok: '거절했습니다.' }))}
			/>
			{open !== undefined && <EntryDialog e={open} onClose={() => setOpen(undefined)} />}
		</>
	)
}
