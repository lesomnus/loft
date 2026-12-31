/**
 * What is said of a reservation that cannot be fulfilled as it was booked, in
 * words: what it waits for, what it takes that is out of use, and what it
 * takes that somebody has out.
 *
 * @module
 */

import type { BusySpan, CalendarEntry, ReservationConflict, ReservationOut, ReservationOutOfUse } from '../../../gen/loft/booking_svc_pb.js'
import { fmt, idStr, sameId } from '../../api.js'
import { goneWord } from '../../words.js'
import type { Note } from './notes.view.js'

/** What the note of what is out of use names. */
export type Gone = { id: Uint8Array; tag: string; name: string; status: string; kind: string }

/** What the server says a reservation takes that is out of use, as the note names it. */
export function goneOf(v: ReservationOutOfUse): Gone {
	return { id: v.resourceId, tag: v.resourceTag, name: v.resourceName, status: v.status, kind: v.resourceKind }
}

/** What of these a reservation booked itself, of the resources it booked. */
export function booked(items: Gone[], resources: Uint8Array[]): Gone[] {
	return items.filter((v) => resources.some((x) => sameId(x, v.id)))
}

/** All of it, as a reservation says it before anybody comes for it. `linked` is whether it is told which hand-over took what is out. */
export function notesOf(e: Pick<CalendarEntry, 'conflicts' | 'outOfUse' | 'out'>, linked: boolean): Note[] {
	return [
		...waiting(e.conflicts),
		...outOfUse(e.outOfUse.map(goneOf), '분실·불용·폐기되었거나 삭제되어 수령할 때 건네지 않습니다.'),
		...out(e.out, linked, '이 예약의 시간과 겹칩니다. 돌아오기 전에는 수령할 때 건넬 수 없습니다. 예약은 그 시간을 그대로 잡고, 돌아오면 알려 드립니다.'),
	]
}

/** And as its pickup says it, of what it left out of what is handed over. */
export function pickupNotes(e: Pick<CalendarEntry, 'conflicts' | 'out'>, gone: Gone[], linked: boolean): Note[] {
	return [
		...waiting(e.conflicts, '이 예약이 잡지 못한 구성품은 건넬 자산에 넣지 않았습니다.', '이 예약이 잡지 못한 수량은 건넬 자산에 넣지 않았습니다.'),
		...outOfUse(gone, '분실·불용·폐기 상태라 건넬 자산에 넣지 않았습니다.'),
		...out(e.out, linked, '누가 가지고 있는 것은 건넬 자산에 넣지 않았습니다. 돌아오면 건넬 수 있습니다.'),
	]
}

/**
 * What a reservation waits for (design 4): the members its kit was given
 * after it was made that something else holds then, and what it booked of a
 * pool that has fewer to give then than the reservations made before it
 * hold. It takes each once there is room, and a member it does not hold is not
 * handed out with the kit. `member` is what the place it is said in does about
 * a kit's member, and `short` about what it waits for of a pool.
 */
function waiting(conflicts: ReservationConflict[], member?: string, short?: string): Note[] {
	const members = conflicts.filter((c) => c.units === 0)
	const pools = conflicts.filter((c) => c.units > 0)
	const what = (c: ReservationConflict) => `${c.resourceTag} ${c.resourceName} (${fmt(c.dateStart)} – ${fmt(c.dateEnd, 'time')})`
	const id = (c: ReservationConflict) => `${idStr(c.resourceId)}-${fmt(c.dateStart)}`
	const notes: Note[] = []
	if (members.length > 0) {
		notes.push({
			title: '구성품 충돌',
			items: members.map((c) => ({
				id: id(c),
				text: `${what(c)}: ${c.heldBy.length === 0 ? '지금은 비어 있어 곧 이 예약에 잡힙니다.' : `${heldByAll(c.heldBy)}이(가) 잡고 있습니다.`}`,
			})),
			more: ['키트에 나중에 더해진 구성품입니다. 비면 이 예약이 잡습니다.', ...(member === undefined ? [] : [member])],
		})
	}
	if (pools.length > 0) {
		notes.push({
			title: '수량 부족',
			items: pools.map((c) => ({
				id: id(c),
				text: `${what(c)}: ${c.units}개 가운데 ${c.available === 0 ? '남은 것이 없습니다.' : `${c.available}개만 남아 있습니다.`}${c.heldBy.length > 0 ? ` ${heldByAll(c.heldBy)}이(가) 잡고 있습니다.` : ''}`,
			})),
			more: ['풀에서 쓸 수 있는 것이 줄었습니다. 다시 생기면 먼저 기다린 예약부터 잡습니다.', ...(short === undefined ? [] : [short])],
		})
	}
	return notes
}

/** What holds what a reservation waits for, as a person says it: the first few. */
function heldByAll(bs: BusySpan[]): string {
	const said = [...new Set(bs.map(heldBy))]
	return said.length > 3 ? `${said.slice(0, 3).join(', ')} 외 ${said.length - 3}건` : said.join(', ')
}

/** What holds a member a reservation waits for, or some of a pool, as a person says it. */
function heldBy(b: BusySpan): string {
	if (b.kind === 'maintenance') return '정비'
	if (b.kind === 'custody') return b.label
	return `'${b.label}' 예약`
}

/**
 * What a reservation takes that is out of use -- lost, retired or disposed
 * (D42, D43), or deleted as registered by mistake, for good (D48). A space it
 * booked is not checked into. Anything else no hand-over takes: what was
 * booked itself, or a member kept in its kit as it went (design 4, D40),
 * which the kit's bookings take until it is taken off the kit. `more` is what
 * the place it is said in does about what is handed over.
 */
function outOfUse(items: Gone[], more: string): Note[] {
	const spaces = items.filter((a) => a.kind === 'space')
	const things = items.filter((a) => a.kind !== 'space')
	const deleted = (vs: Gone[]) => vs.some((a) => a.status === 'voided')
	const named = (vs: Gone[]) => vs.map((a) => ({ id: idStr(a.id), text: `${a.tag} ${a.name}: ${goneWord[a.status] ?? a.status}` }))
	const notes: Note[] = []
	if (things.length > 0) {
		notes.push({
			title: '건넬 수 없는 자산',
			items: named(things),
			more: [
				`${more} 키트의 구성품으로 남아 있으면 그 키트의 예약이 계속 잡습니다.`,
				...(deleted(things) ? ['삭제한 것은 다시 쓸 수 없습니다. 예약을 취소하고 다른 것으로 다시 예약하세요.'] : []),
			],
		})
	}
	if (spaces.length > 0) {
		notes.push({
			title: '쓸 수 없는 공간',
			items: named(spaces),
			more: [
				deleted(spaces)
					? '삭제한 공간이라 체크인할 수 없습니다. 예약을 취소하고 다른 곳으로 다시 예약하세요.'
					: '분실·불용·폐기 상태라 체크인할 수 없습니다. 다시 쓸 수 있게 되면 체크인할 수 있습니다.',
			],
		})
	}
	return notes
}

/**
 * What a reservation takes that somebody has out over its time (D53): lent
 * until when, or lent and late, or handed over for keeps until it is
 * returned. The reservation keeps its time, and its pickup does not hand the
 * thing over until it is back. `more` is what the place it is said in does
 * about it.
 */
function out(items: ReservationOut[], linked: boolean, more: string): Note[] {
	if (items.length === 0) return []
	const until = (v: ReservationOut) =>
		v.overdue ? `반납 기한(${fmt(v.dateDue)})이 지났는데 아직 돌아오지 않았습니다` : v.kind === 'loan' ? `${fmt(v.dateDue)}까지 대여 중입니다` : '지급되어 반납될 때까지 나가 있습니다'
	return [
		{
			title: '나가 있는 자산',
			items: items.map((v) => ({
				id: idStr(v.resourceId),
				text: `${v.resourceTag} ${v.resourceName}: ${until(v)}`,
				href: linked ? `/custody/${idStr(v.custodyId)}` : undefined,
			})),
			more: [more],
		},
	]
}

/**
 * What a reservation in `status` is not while what it booked is out of use
 * (D43): approved, or confirmed from a hold -- saying yes to it is booking it
 * -- nor a kit or a group of it picked up. That a space is not checked into
 * is its note's to say, and an item is left out of a pickup that goes on.
 */
export function unusable(status: string, items: Gone[]): string | undefined {
	if (items.length === 0) return undefined
	if (status === 'held') return '예약한 것이 쓸 수 없는 상태라 확정할 수 없습니다. 취소하세요.'
	if (status === 'requested') return '예약한 것이 쓸 수 없는 상태라 승인할 수 없습니다. 거절하거나 취소하세요.'
	if (status === 'confirmed' && items.some((v) => v.kind === 'kit' || v.kind === 'group')) return '예약한 것이 쓸 수 없는 상태라 수령할 수 없습니다.'
	return undefined
}
