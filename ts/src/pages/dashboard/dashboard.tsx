import { useState, type ReactNode } from 'react'

import type { CalendarEntry } from '../../../gen/loft/booking_svc_pb.js'
import { AssetService, CustodyService, NotificationService, ReservationService, ago, fmt, idStr, minute, ref, ts } from '../../api.js'
import { loaded, mark } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useRpc } from '../../rpc.js'
import { kindWord, markWord, reservationWord, statusWord } from '../../words.js'
import { EntryDialog } from '../reservations/entry-dialog.js'
import DashboardView, { type Booking } from './dashboard.view.js'

export function Dashboard(): ReactNode {
	const c = useCatalog()
	const summary = useRpc(AssetService.method.report, { kind: 'summary' }, { poll: 120_000 })
	const low = useRpc(AssetService.method.report, { kind: 'stock' })
	const mine = useRpc(AssetService.method.search, c.me.party === undefined ? null : { custodian: ref(c.me.party.id), size: 50 })
	const now = minute()
	const week = new Date(now.getTime() + 7 * 86400_000)
	const cal = useRpc(ReservationService.method.calendar, { dateFrom: ts(now), dateTo: ts(week), mine: true })
	// The requests a manager decides, as the approvals tab reads them: the
	// sweep lets go of one once it has begun, so all of them are from now on.
	const approves = c.may(ReservationService.method.approve)
	const pending = useRpc(
		ReservationService.method.calendar,
		approves ? { statuses: ['requested'], dateFrom: ts(new Date(now.getTime() - 86400_000)), dateTo: ts(new Date(now.getTime() + 3650 * 86400_000)) } : null,
	)
	const inbox = useRpc(NotificationService.method.inbox, { size: 6 }, { poll: 60_000 })
	// What is late, by who has it as a list tells people apart and by how
	// many of the workspace's days, as the report of what is out says both
	// (D54): due earlier today is late, and no day late yet.
	const takesBack = c.may(CustodyService.method.return)
	const overdue = useRpc(AssetService.method.report, takesBack ? { kind: 'custody' } : null)
	const openCustody = useRpc(CustodyService.method.list, c.me.party === undefined ? null : { filters: [{ party: ref(c.me.party.id) }], size: 50 })

	// A reservation listed here opens as it does wherever it is listed (D45).
	const [open, setOpen] = useState<CalendarEntry>()

	const v = (group: string, key: string): number | undefined =>
		summary.data === undefined ? undefined : (summary.data.rows.find((r) => r.group === group && r.key === key)?.value ?? 0)

	const booking = (e: CalendarEntry): Booking => ({
		id: idStr(e.reservation?.id),
		name: e.reservation?.name ?? '',
		when: fmt(e.reservation?.dateStart),
		who: e.partyName || c.called(e.reservation?.party?.id),
		state: mark(reservationWord, e.reservation?.status ?? ''),
		wrong: markWord(e) || undefined,
	})

	return (
		<>
			<DashboardView
				name={c.me.party?.name ?? c.me.holder?.alias ?? ''}
				workspace={c.me.workspaceName}
				figures={[
					{ label: '물품', value: v('kind', 'item'), href: '/assets?kind=item' },
					{ label: '공간', value: v('kind', 'space'), href: '/spaces' },
					{ label: '수리 중', value: v('status', 'in_repair'), tone: 'warning', href: '/assets?status=in_repair' },
					{ label: '분실', value: v('status', 'lost'), tone: 'danger', href: '/assets?status=lost' },
					{ label: '지급·대여 중', value: v('custody', 'open'), href: '/custody' },
					{ label: '반납 기한 지남', value: v('custody', 'overdue'), tone: 'danger', href: '/custody?overdue=1' },
					{ label: '진행 중 작업', value: v('work', 'open'), href: '/work' },
					{ label: '재고 부족', value: low.data?.rows.length, tone: 'warning', href: '/stock' },
				]}
				// Somebody the register has no record of holds nothing.
				mine={c.me.party === undefined ? { data: [] } : loaded(mine, (d) => d.items.slice(0, 8).map((a) => ({ id: idStr(a.id), tag: a.tag, name: a.name, state: mark(statusWord, a.status) })))}
				unacknowledged={openCustody.data?.items.some((x) => x.status === 'open' && x.dateAcknowledged === undefined)}
				bookings={loaded(cal, (d) => d.entries.slice(0, 8).map(booking))}
				requests={approves ? loaded(pending, (d) => d.entries.map(booking)) : undefined}
				onBooking={(id) => setOpen([...(cal.data?.entries ?? []), ...(pending.data?.entries ?? [])].find((e) => idStr(e.reservation?.id) === id))}
				overdue={
					takesBack
						? loaded(overdue, (d) =>
								d.rows.filter((r) => r.group === 'overdue').map((r) => ({ id: r.key, name: r.label, late: r.value > 0 ? `${r.value}일 지남` : '오늘 지남' })),
							)
						: undefined
				}
				low={loaded(low, (d) => d.rows.map((r) => ({ id: r.key, name: r.label, left: `${r.value} / 기준 ${r.detail['threshold']}` })))}
				notices={loaded(inbox, (d) => d.items.map((n) => ({ id: idStr(n.id), name: n.name, text: n.desc, when: ago(n.dateCreated), unread: n.dateRead === undefined })))}
				types={loaded(summary, (d) =>
					d.rows
						.filter((r) => r.group === 'type')
						.sort((a, b) => b.value - a.value)
						.slice(0, 10)
						.map((r) => ({ id: r.key, name: r.label, count: r.value })),
				)}
				kinds={Object.entries(kindWord)
					.map(([k, w]) => `${w} ${v('kind', k) ?? 0}`)
					.join(' · ')}
			/>
			{open !== undefined && <EntryDialog e={open} onClose={() => setOpen(undefined)} />}
		</>
	)
}
