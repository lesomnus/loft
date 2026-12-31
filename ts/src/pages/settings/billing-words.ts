/**
 * What levyan, the billing service, says of a workspace, in a person's words
 * (design 7.9, levyan#14): of who pays for it, what it used and what that
 * comes to. Its dates are on the workspace's wall, and never on the browser's.
 *
 * @module
 */

import type { Timestamp } from '@bufbuild/protobuf/wkt'

import {
	BillingCollectionState,
	BillingDeclineKind,
	type BillingAllowance,
	type BillingCredit,
	type BillingDunning,
	type BillingLine,
	type BillingPeriod,
	type BillingPool,
} from '../../../gen/loft/payment_pb.js'
import { dateOf, fmt, money } from '../../api.js'
import type { Mark } from '../../app/view.js'

/** Whether what a billing account is billed can be collected, as a person says it, and what it is drawn in. */
export const collectionWord: Record<number, Mark> = {
	[BillingCollectionState.COLLECTABLE]: { word: '결제 가능', tone: 'success' },
	[BillingCollectionState.NO_SUBSCRIPTION]: { word: '결제수단 없음', tone: 'warning' },
	[BillingCollectionState.PAST_DUE]: { word: '결제 실패, 다시 시도 중', tone: 'danger' },
	[BillingCollectionState.PAUSED]: { word: '일시정지', tone: 'warning' },
	[BillingCollectionState.CANCELED]: { word: '구독 끝남', tone: 'danger' },
	[BillingCollectionState.NEEDS_ACTION]: { word: '확인이 필요함', tone: 'warning' },
}

/** What each not collectable state asks of the payer. */
export const collectionDo: Record<number, string> = {
	[BillingCollectionState.NO_SUBSCRIPTION]: '결제수단을 등록하세요.',
	[BillingCollectionState.PAST_DUE]: '결제가 실패해 Paddle이 다시 시도하고 있습니다. Paddle이 보낸 메일에서 결제수단을 바꿀 수 있습니다.',
	[BillingCollectionState.PAUSED]: '구독이 일시정지되었습니다.',
	[BillingCollectionState.CANCELED]: '구독이 끝났습니다. 결제수단을 다시 등록하세요.',
	[BillingCollectionState.NEEDS_ACTION]: '결제가 확인을 기다립니다(카드사 앱의 승인 같은 것). Paddle이 보낸 안내를 따르세요.',
}

/**
 * What is done of an invoice whose charge failed, as the people who run a
 * workspace it bills are told it (levyan's `docs/apps.md`, 6): by the kind of
 * its latest decline, what to do and by when -- when it is charged again,
 * from when every workspace it bills is restricted and from when it is
 * read-only, or that it is -- and nothing levyan did not say.
 */
export function dunningSaid(d: BillingDunning): string {
	const failed = fmt(d.dateFailed, 'date')
	const now = new Date()
	const from = dateOf(d.dateRestricted)
	const passed = from !== undefined && from <= now
	const readOnly = dateOf(d.dateReadonly)
	const stage2 = readOnly === undefined ? '' : readOnly <= now ? ` ${fmt(readOnly, 'date')}부터 읽기 전용입니다.` : ` ${fmt(readOnly, 'date')}부터는 읽기 전용이 됩니다.`
	const restricts =
		(from === undefined ? '' : passed ? `${fmt(from, 'date')}부터 제한되었습니다.` : `${fmt(from, 'date')}까지 결제되지 않으면 제한됩니다.`) +
		stage2 +
		(passed ? ' 결제되면 곧 풀립니다.' : '')
	switch (d.kind) {
		case BillingDeclineKind.FRAUD:
			return `${failed}에 결제가 거절되어 제한되었습니다. 다른 결제수단을 써 주세요.${stage2}`
		case BillingDeclineKind.REPLACE:
			return `${failed}에 결제가 실패했습니다. 결제수단을 바꿔 주세요. ${restricts}`
		default:
			return d.dateNextRetried !== undefined
				? `${failed}에 결제가 실패했습니다. ${fmt(d.dateNextRetried)}에 다시 시도합니다. ${restricts}`
				: `${failed}에 결제가 실패했고, 다시 시도할 일정이 남지 않았습니다. 결제수단을 바꾸면 바로 다시 청구합니다. ${restricts}`
	}
}

/** What each meter is called. */
export const meterWord: Record<string, string> = {
	'loft.assets.active': '활성 자산',
	'loft.attachments.bytes': '첨부 저장량',
	'loft.members': '구성원',
	'loft.history.retention_days': '이력 보존 기간',
}

/**
 * What each meter reads in (`proto/loft/meter.proto`, and `retention.Meter`),
 * for what levyan says of one beside the lines, which say theirs: an
 * allowance, a pool.
 */
export const meterUnit: Record<string, string> = {
	'loft.assets.active': '{asset}',
	'loft.attachments.bytes': 'By',
	'loft.members': '{member}',
	'loft.history.retention_days': 'd',
}

/** A period, as the days it covers: its end is the first moment after it. */
export function periodText(p: BillingPeriod | undefined): string {
	const start = dateOf(p?.dateStart)
	const end = dateOf(p?.dateEnd)
	if (start === undefined || end === undefined) return ''
	return `${fmt(start, 'date')} – ${fmt(new Date(end.getTime() - 1), 'date')}`
}

/**
 * A decimal levyan writes -- "338.709677", exact to six digits after the
 * point and cut there -- as millionths of it, exactly; one it did not write,
 * as a levyan from before it said any leaves it, is nothing.
 */
export function micros(v: string): bigint {
	const m = /^(-?)(\d+)(?:\.(\d{1,6}))?$/.exec(v.trim())
	if (m === null) return 0n
	const n = BigInt((m[2] ?? '0') + (m[3] ?? '').padEnd(6, '0'))
	return m[1] === '-' ? -n : n
}

/**
 * Millionths as a person reads them, with `unit` after: to the first digit
 * after the point, rounded half up, with their thousands -- "1,212.9개" --
 * and an amount that is not nothing but would round to it, as less than the
 * least this shows, "0.1개 미만", rather than as nothing.
 */
export function tenths(n: bigint, unit: string): string {
	const neg = n < 0n
	const a = neg ? -n : n
	const t = (a + 50_000n) / 100_000n
	if (t === 0n) return a === 0n || neg ? `0${unit}` : `0.1${unit} 미만`
	return `${neg ? '-' : ''}${(Number(t) / 10).toLocaleString('ko-KR', { maximumFractionDigits: 1 })}${unit}`
}

/** A quantity of a meter's unit, in millionths, as a line says it (`tenths`): 개, 명, 일, or bytes. */
export function quantity(n: bigint, unit: string): string {
	switch (unit) {
		case '{asset}':
			return tenths(n, '개')
		case '{member}':
			return tenths(n, '명')
		case 'd':
			return tenths(n, '일')
		case 'By':
			return bytes(Number(n) / 1e6)
		default:
			return tenths(n, ` ${unit}`)
	}
}

/**
 * A pool's quantity, in millionths: of its meter's unit for a period, which
 * is a month, as `quantity` says the unit -- every meter of Loft's is a
 * stock, so an asset-month is an asset held for a month, "8,800 자산·월".
 */
export function poolQuantity(n: bigint, unit: string): string {
	switch (unit) {
		case '{asset}':
			return tenths(n, ' 자산·월')
		case '{member}':
			return tenths(n, ' 구성원·월')
		case 'By':
			return `${bytes(Number(n) / 1e6)}·월`
		default:
			return tenths(n, ` ${unit}·월`)
	}
}

/** What a line used, in its unit (`quantity`): a history kept for none of its days is kept forever. */
export function usageText(l: BillingLine): string {
	const n = micros(l.usage)
	return l.unit === 'd' && n === 0n ? '영원히' : quantity(n, l.unit)
}

/** Bytes as a person reads them, by the largest of the units it is at least one of, to the first digit after the point. */
export function bytes(n: number): string {
	const units = ['B', 'KB', 'MB', 'GB', 'TB']
	let v = Math.abs(n)
	let i = 0
	while (v >= 1024 && i < units.length - 1) {
		v /= 1024
		i++
	}
	const s = v.toLocaleString('ko-KR', { maximumFractionDigits: 1 })
	if (s === '0' && n !== 0) return '0.1 B 미만'
	return `${n < 0 ? '-' : ''}${s} ${units[i]}`
}

/**
 * The last day of a stretch that ends at `end` -- the first moment it is
 * over -- as the page says a day: what is in force until 2027-05-01 00:00 is
 * "2027. 4. 30.까지".
 */
export function lastDay(end: Timestamp | undefined): string {
	const d = dateOf(end)
	return d === undefined ? '' : fmt(new Date(d.getTime() - 1), 'date')
}

/** How long before a credit expires the page says it soon will (levyan's `docs/apps.md`, 7, has the app say). */
export const expiresSoon = 30 * 24 * 3600_000

/** Whether `c` expires within `expiresSoon`. */
export function soonGone(c: BillingCredit, now: Date): boolean {
	const d = dateOf(c.dateExpired)
	return d !== undefined && d.getTime() - now.getTime() <= expiresSoon
}

/** What is left of a credit, of what was granted, and until when: "70,000원 남음 (100,000원 중, 2027. 10. 31.까지)". */
export function creditText(c: BillingCredit): string {
	const until = lastDay(c.dateExpired)
	return `${money(c.left, c.currency)} 남음 (${money(c.granted, c.currency)} 중${until === '' ? '' : `, ${until}까지`})`
}

/** A line's amount, which is a decimal of the currency's minor unit: whole units of it, rounded down as the total is. */
export function lineAmount(a: string, currency: string): string {
	const n = Number(a)
	return Number.isFinite(n) ? money(Math.floor(n), currency) : a
}

/** An allowance as the usage says it: "프로모션 무료량: 활성 자산 +500개 (2027. 4. 30.까지)", and from when, where that is past the period's start. */
export function allowanceText(a: BillingAllowance, unit: string, start: Date | undefined): string {
	const from = dateOf(a.dateEffective)
	const when = [from !== undefined && start !== undefined && from > start ? `${fmt(from, 'date')}부터` : '', a.dateExpired !== undefined ? `${lastDay(a.dateExpired)}까지` : '']
		.filter((v) => v !== '')
		.join(' ')
	return `프로모션 무료량: ${meterWord[a.meter] ?? a.meter} +${quantity(a.quantity * 1_000_000n, unit)}${when === '' ? '' : ` (${when})`}`
}

/**
 * A pool as the usage says it: what the periods closed left of what was
 * granted, until when, and what is left once this period takes what its lines
 * take (`takes`) -- or, as `out`, that it would take what is left.
 */
export function poolText(p: BillingPool, unit: string, takes: bigint, start: Date | undefined): { text: string; out: boolean } {
	const left = micros(p.left)
	const after = left - takes
	const from = dateOf(p.dateEffective)
	const when = [from !== undefined && start !== undefined && from > start ? `${fmt(from, 'date')}부터` : '', p.dateExpired !== undefined ? `${lastDay(p.dateExpired)}까지` : '']
		.filter((v) => v !== '')
		.join(' ')
	const has = `사용량 크레딧: ${poolQuantity(left, unit)} 남음 (${poolQuantity(p.granted * 1_000_000n, unit)} 중${when === '' ? '' : `, ${when}`}).`
	if (takes > 0n && after > 0n) return { text: `${has} 이번 기간에 ${poolQuantity(takes, unit)}을 쓰면 ${poolQuantity(after, unit)}이 남습니다.`, out: false }
	return { text: has, out: takes > 0n }
}

/** One line of a period, as a person reads it: a cell each. */
export type LineText = { id: string; what: string; corrects?: string; used: string; free: string; pooled: string; paid: string; amount: string }

/**
 * One line: what its meter was used; what was included for nothing -- what
 * its prices include, and what an allowance gave on top (`allowance`, "100개
 * + 프로모션 338.7개"); what of what was billable past that a pool took
 * (`pooled`), in the pool's unit; what is left to price; and what it comes
 * to. A line priced by bands, or by nothing, says its use and its amount,
 * and nothing it is not priced by.
 */
export function lineText(l: BillingLine, at: number, currency: string): LineText {
	const included = micros(l.included)
	const allowance = micros(l.allowance)
	const billable = micros(l.billable)
	const pooled = micros(l.pooled)
	const byUnit = included !== 0n || billable !== 0n || allowance !== 0n || pooled !== 0n
	const priced = included - allowance
	const free = !byUnit
		? '-'
		: allowance === 0n
			? quantity(included, l.unit)
			: [priced !== 0n ? quantity(priced, l.unit) : '', `프로모션 ${quantity(allowance, l.unit)}`].filter((v) => v !== '').join(' + ')
	return {
		id: `${l.meter}-${at}`,
		what: meterWord[l.meter] ?? l.meter,
		corrects: l.corrects === undefined ? undefined : periodText(l.corrects),
		used: usageText(l),
		free,
		pooled: pooled === 0n ? '-' : poolQuantity(pooled, l.unit),
		paid: byUnit ? quantity(billable - pooled, l.unit) : '-',
		amount: currency === '' ? '-' : lineAmount(l.amount, currency),
	}
}
