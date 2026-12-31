import { useState, type ReactNode } from 'react'

import type { Asset } from '../../../gen/loft/asset_pb.js'
import type { Bookable } from '../../../gen/loft/booking_pb.js'
import { BookableService, idStr, ref } from '../../api.js'
import { useAssets } from '../../app/choices.js'
import { useCatalog } from '../../catalog.js'
import { useAct } from '../../rpc.js'
import BookableView, { type BookableDraft } from './dialogs/bookable.view.js'
import BookablesView from './tabs/bookables.view.js'

const weekdays = ['일', '월', '화', '수', '목', '금', '토']

/** The hour a minute of the day is in. */
const hour = (minute: number): number => Math.floor(minute / 60)

/** Its rules, in a line of a list. */
function rulesOf(b: Bookable, a: Asset | undefined): string {
	const r = b.hours?.ranges ?? []
	return [
		b.approval ? '승인 필요' : '',
		b.units > 1 || a?.kind === 'group' ? `${b.units}개` : '',
		b.hours !== undefined ? `${r.map((v) => weekdays[v.weekday]).join('')} ${hour(r[0]?.fromMinute ?? 0)}–${hour(r[0]?.toMinute ?? 0)}시` : '언제나',
		b.exclusiveGroup !== '' ? `그룹 ${b.exclusiveGroup}` : '',
	]
		.filter((v) => v !== '')
		.join(' · ')
}

function draftOf(b: Bookable): BookableDraft {
	const r = b.hours?.ranges[0]
	return {
		enabled: b.enabled,
		approval: b.approval,
		days: b.hours?.ranges.map((v) => v.weekday) ?? [],
		from: String(hour(r?.fromMinute ?? 480)),
		to: String(hour(r?.toMinute ?? 1200)),
		min: String(b.minMinutes),
		max: String(Math.round(b.maxMinutes / 60)),
		before: String(b.bufferBefore),
		after: String(b.bufferAfter),
		horizon: String(b.horizonDays),
		units: String(b.units),
		group: b.exclusiveGroup,
	}
}

export function Bookables(): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const assets = useAssets(c.bookables.map((b) => b.asset?.id))
	const [open, setOpen] = useState<string>()
	const b = open === undefined ? undefined : c.bookables.find((v) => idStr(v.id) === open)
	return (
		<>
			<BookablesView
				bookables={c.bookables.map((v) => {
					const a = assets.get(idStr(v.asset?.id))
					return { id: idStr(v.id), name: a?.name ?? '…', tag: a?.tag ?? '', rules: rulesOf(v, a), off: !v.enabled }
				})}
				onOpen={c.may(BookableService.method.update) ? setOpen : undefined}
			/>
			{b !== undefined && (
				<BookableView
					key={open}
					was={draftOf(b)}
					pool={assets.get(idStr(b.asset?.id))?.kind === 'group'}
					onClose={() => setOpen(undefined)}
					onSubmit={async (v) =>
						(await act(
							BookableService.method.update,
							{
								ref: ref(b.id),
								approval: v.approval,
								enabled: v.enabled,
								hours: v.days.length > 0 ? { ranges: v.days.map((weekday) => ({ weekday, fromMinute: Number(v.from) * 60, toMinute: Number(v.to) * 60 })) } : undefined,
								hoursNull: v.days.length === 0,
								maxMinutes: Math.round(Number(v.max) * 60),
								minMinutes: Number(v.min),
								bufferBefore: Number(v.before),
								bufferAfter: Number(v.after),
								horizonDays: Number(v.horizon),
								exclusiveGroup: v.group,
								// A group's units are what its members say -- as many as
								// are in use -- so a number is sent only when somebody
								// changed it: a group nothing is a member of has the
								// units it is given.
								units: v.units === String(b.units) ? 0 : Number(v.units),
							},
							{ ok: '바꿨습니다.' },
						)) !== undefined
					}
				/>
			)}
		</>
	)
}
