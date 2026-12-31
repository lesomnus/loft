/**
 * How often a reservation comes back: what is chosen from, and any rule the
 * server keeps (an RRULE), in words.
 *
 * @module
 */

import type { Option } from '../../app/view.js'

export const repeats: Option[] = [
	{ value: '', label: '반복 없음' },
	...['FREQ=DAILY;COUNT=5', 'FREQ=WEEKLY;COUNT=4', 'FREQ=WEEKLY;COUNT=12', 'FREQ=WEEKLY;INTERVAL=2;COUNT=6', 'FREQ=MONTHLY;COUNT=6'].map((value) => ({
		value,
		label: repeatWord(value),
	})),
]

/** A rule as people say it: `매주 4회`, `격주 6회`. One that says more than these is left as it is. */
export function repeatWord(rule: string): string {
	const said = new Map(rule.replace(/^RRULE:/, '').split(';').map((v) => v.split('=') as [string, string]))
	const every = Number(said.get('INTERVAL') ?? 1)
	const unit = {
		DAILY: ['매일', `${every}일마다`],
		WEEKLY: ['매주', every === 2 ? '격주' : `${every}주마다`],
		MONTHLY: ['매월', `${every}개월마다`],
		YEARLY: ['매년', `${every}년마다`],
	}[said.get('FREQ') ?? '']
	const until = /^(\d{4})(\d{2})(\d{2})/.exec(said.get('UNTIL') ?? '')
	for (const v of ['FREQ', 'INTERVAL', 'COUNT', 'UNTIL']) said.delete(v)
	if (unit === undefined || said.size > 0) return rule
	const count = /COUNT=(\d+)/.exec(rule)?.[1]
	return [unit[every === 1 ? 0 : 1], count && `${count}회`, until && `${until[1]}-${until[2]}-${until[3]}까지`].filter(Boolean).join(' ')
}
