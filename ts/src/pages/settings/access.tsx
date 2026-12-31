/**
 * The workspace's access record, a month at a time, as its administrators
 * review it (loft#136): who read, wrote or took out whose data, from where,
 * and what a download was for -- and that they looked it over. PIPA's safety
 * measures ask for it every month.
 *
 * @module
 */

import { useState, type ReactNode } from 'react'

import { AccessReviewService, AccessService, at, fmt, fmtWith, idBytes, idStr, ts, wall } from '../../api.js'
import { loaded, optionsOf } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useAct, useRpc } from '../../rpc.js'
import { useCursor } from './cursor.js'
import AccessView from './tabs/access.view.js'
import ReviewsView from './tabs/reviews.view.js'

const accessWord: Record<string, string> = { read: '조회', write: '수정', download: '내려받기' }

/**
 * What a row the record names holds of somebody, by its kind, for one that is
 * no person or membership -- those are named: a notice's words, an event's
 * reason, and the memos and notes that are somebody's own words (design D56).
 */
const subjectWord: Record<string, string> = {
	notification: '알림',
	event: '작업 기록의 사유',
	custody: '지급·대여 메모',
	reservation: '예약 메모',
	'work-order': '작업 설명',
	purchase: '구매 메모',
	'inventory-count': '실사 메모',
	'count-finding': '실사 발견 메모',
	'access-review': '점검 결과',
	tenant: '닫은 사유',
}

export function Access(): ReactNode {
	const c = useCatalog()
	const act = useAct()
	// Last month, on the workspace's wall: the one a review is usually of.
	const [month, setMonth] = useState(() => {
		const w = wall(new Date())
		return { y: w.y, m: w.m - 1 }
	})
	const from = at(month.y, month.m, 1)
	const to = at(month.y, month.m + 1, 1)
	const [filters, setFilters] = useState({ actor: '', subject: '', kind: '' })
	const cursor = useCursor()
	const q = useRpc(AccessService.method.review, {
		dateFrom: ts(from),
		dateTo: ts(to),
		actor: filters.actor === '' ? undefined : idBytes(filters.actor),
		subject: filters.subject === '' ? undefined : idBytes(filters.subject),
		kind: filters.kind,
		size: 50,
		after: cursor.after,
	})
	const reviews = useRpc(AccessReviewService.method.list, { size: 24 })
	const next = q.data?.next ?? ''
	const busy = q.state === 'pending'
	const name = (holder: Uint8Array | undefined): string => c.called(c.parties.find((p) => idStr(p.holder?.id) === idStr(holder))?.id) || '?'
	const label = fmtWith({ year: 'numeric', month: 'long' }, from)

	return (
		<>
			<AccessView
				month={label}
				onMonth={(by) => {
					const w = wall(at(month.y, month.m + by, 1))
					setMonth({ y: w.y, m: w.m })
					cursor.reset()
				}}
				onReload={q.reload}
				filters={filters}
				onFilter={(k, v) => {
					setFilters({ ...filters, [k]: v })
					cursor.reset()
				}}
				options={{
					actor: [
						{ value: '', label: '모든 구성원' },
						...c.parties.filter((p) => p.holder !== undefined).map((p) => ({ value: idStr(p.holder?.id), label: c.called(p.id) })),
					],
					subject: [{ value: '', label: '모든 사람' }, ...c.parties.filter((p) => p.kind === 'person').map((p) => ({ value: idStr(p.id), label: c.called(p.id) }))],
					kind: [{ value: '', label: '모든 종류' }, ...optionsOf(accessWord)],
				}}
				record={loaded(q, (d) => ({
					calls: d.calls,
					downloads: d.downloads,
					refused: d.refused,
					rows: d.items.map((e) => {
						const rest = e.subjectCount - e.subjects.length
						return {
							id: idStr(e.id),
							when: fmt(e.dateCreated),
							who: e.actorName,
							kind: accessWord[e.kind] ?? e.kind,
							action: e.action.replace('/loft.', ''),
							whose: `${e.subjects.map((s) => s.name || subjectWord[s.kind] || s.kind).join(', ')}${rest > 0 ? ` 외 ${rest}건` : ''}`,
							from: e.address || '-',
							result: e.result === 'ok' ? '성공' : `거부 (${e.result})`,
							why: e.reason || (e.kind === 'download' ? '없음' : ''),
						}
					}),
				}))}
				busy={busy}
				page={cursor.page}
				more={next !== ''}
				onPage={(p) => cursor.goTo(p, next)}
			/>
			<ReviewsView
				month={label}
				reviews={loaded(reviews, (d) =>
					d.items.map((r) => ({
						id: idStr(r.id),
						period: `${fmt(r.dateStart, 'date')} – ${fmt(r.dateEnd === undefined ? undefined : new Date(Number(r.dateEnd.seconds) * 1000 - 1), 'date')}`,
						who: name(r.reviewer?.id),
						when: fmt(r.dateCreated),
						calls: r.calls,
						downloads: r.downloads,
						refused: r.refused,
						found: r.desc,
					})),
				)}
				onReview={async (desc) => (await act(AccessReviewService.method.add, { dateStart: ts(from), dateEnd: ts(to), desc }, { ok: '점검을 기록했습니다.' })) !== undefined}
			/>
		</>
	)
}
