/**
 * What the frame says above every page while the billing is not in order: what
 * to do, and where. Other areas import it from here and by these props.
 *
 * @module
 */

import type { ReactNode } from 'react'

import { PaymentService, dateOf, fmt } from '../../api.js'
import { useCatalog } from '../../catalog.js'
import { useReadOnly, useRestricted, useRpc } from '../../rpc.js'
import type { Session } from '../../session.js'
import BannerView from './banner.view.js'
import { collectionDo, collectionWord } from './billing-words.js'

/** The soonest of `dates`, or undefined for none. */
function soonest(dates: (Date | undefined)[]): Date | undefined {
	let out: Date | undefined
	for (const d of dates) if (d !== undefined && (out === undefined || d < out)) out = d
	return out
}

/**
 * What a workspace says above every page while nobody pays for it, while an
 * invoice that bills it failed to be charged, once it is restricted, and once
 * it is read-only -- what to do, and where (levyan's `docs/apps.md`, 3, 4 and
 * 6). Every member is told it is restricted or read-only, by the copy of
 * levyan's grants its writes are held to (`PartyService.Me`) or by a write
 * refused for it; read-only, the second stage, is said over the first, and
 * before it comes, from when it will (`date_readonly`), to whoever reads it.
 * Why, and what comes before, the people who run it are told from who pays
 * for it (`GetPayer`), which they alone read, and are sent to the
 * workspace's billing; everybody else, to them. Where a payer settles it is
 * where a payer pays, which is not here, and is not linked (D81).
 *
 * And while nothing failed and nothing is restricted, the people who run it
 * are told the billing account it is paid for with cannot be collected from
 * yet (`GetPayer`'s collection; `docs/apps.md`, 4): its state, in the words of
 * what it asks, said to the payer as theirs to do. It restricts nothing, and
 * says so.
 */
export function BillingBanner(props: { session: Session }): ReactNode {
	const c = useCatalog()
	const refused = useRestricted()
	const refusedReadOnly = useReadOnly()
	const billed = props.session.billing === true
	const admin = c.may(PaymentService.method.getPayer)
	const owner = c.may(PaymentService.method.offer)
	const payer = useRpc(PaymentService.method.getPayer, billed && admin ? {} : null, { poll: 10 * 60_000 })
	const p = payer.data?.payer
	const now = new Date()

	// What restricts it, or will: having no payer, and the invoice that
	// restricts soonest of those whose charge failed that bill the
	// workspace. And from when it is read-only, the second stage (design
	// 7.10): the soonest either says.
	const nobodyPays = p?.datePayerless !== undefined
	const payerlessFrom = nobodyPays ? dateOf(p.dateRestricted) : undefined
	const dunnings = p?.dunning ?? []
	const dunning = dunnings[0]
	const dunningFrom = dateOf(dunning?.dateRestricted)
	const readOnlyFrom = soonest([nobodyPays ? dateOf(p.dateReadonly) : undefined, ...dunnings.map((d) => dateOf(d.dateReadonly))])
	const passed = (v: Date | undefined): v is Date => v !== undefined && v <= now
	// Read-only holds it to more than the first stage: by its own grant, as
	// its writes are held, or -- to whoever knows its day -- once that passed,
	// as levyan has a page say it before the grant comes (`docs/apps.md`, 3).
	const readOnly = c.me.readonly || refusedReadOnly || passed(readOnlyFrom)
	const restricted = readOnly || c.me.restricted || refused || passed(payerlessFrom) || passed(dunningFrom)
	const payerIsMe = p?.current !== undefined && p.current.account === props.session.id

	// Where to go: the workspace's settings for its owner and administrators,
	// and nowhere outside the workspace (D81).
	const settings = (label: string) => ({ href: '/settings?tab=billing', label })
	const see = settings(owner ? '결제 설정 보기 →' : '결제 설정 보기 → (결제 담당은 소유자가 정합니다)')

	if (!restricted && payerlessFrom === undefined && dunning === undefined && readOnlyFrom === undefined) {
		// Nothing failed, and nothing is restricted: whether the billing
		// account it is paid for with can be collected, to the people who
		// run it, who alone read who pays for it.
		const state = p?.collection?.state
		const asked = state === undefined ? undefined : collectionDo[state]
		if (!admin || state === undefined || asked === undefined) return null
		return (
			<BannerView
				tone="warning"
				title={`이 워크스페이스를 내는 결제 계정으로 지금 결제할 수 없습니다: ${collectionWord[state]?.word ?? ''}.`}
				text={`${payerIsMe ? asked : `결제 담당이 할 일: ${asked}`} 이 때문에 제한된 것은 없습니다.`}
				go={see}
			/>
		)
	}

	const go = !admin ? undefined : owner && payerlessFrom !== undefined ? settings('결제 담당 정하기 →') : see
	const said = (title: string, text: string): ReactNode => <BannerView tone="danger" title={title} text={text} go={go} ask="워크스페이스의 소유자나 관리자에게 알려 주세요." />
	const from = (v: Date | undefined): string => (v === undefined ? '' : `${fmt(v, 'date')}부터 `)
	const grows = '자산 등록, 첨부 올리기처럼 청구되는 것을 늘리는 일'
	// What is said of the second stage before it comes.
	const becomesReadOnly =
		readOnlyFrom !== undefined
			? ` ${fmt(readOnlyFrom, 'date')}부터는 읽기 전용이 되어 워크스페이스의 데이터를 바꿀 수 없게 됩니다. 보기, 내보내기, 결제, 떠나기는 그때도 할 수 있습니다.`
			: ''

	if (readOnly) {
		// Since when, why, as far as the banner knows it -- nobody paying for
		// it, or the invoice whose charge failed first -- and what ends it, to
		// the people who run it: who alone know why.
		const why = nobodyPays
			? '결제 담당이 없는 채로 오래 지나'
			: dunning !== undefined
				? `${fmt(dunning.dateFailed, 'date')}에 결제가 실패한 청구서가 아직 결제되지 않아`
				: '결제가 오래 정리되지 않아'
		const ends = !admin ? '결제가 정리되면' : nobodyPays ? '결제 담당이 정해지면' : payerIsMe ? '내가 밀린 청구서를 결제하면' : '결제 담당이 밀린 청구서를 결제하면'
		return said(
			`이 워크스페이스는 ${passed(readOnlyFrom) ? from(readOnlyFrom) : ''}읽기 전용입니다.`,
			`${why} 워크스페이스의 데이터는 바꿀 수 없습니다. 보기, 내보내기, 결제, 떠나기는 할 수 있습니다. ${ends} 곧 다시 바꿀 수 있습니다.`,
		)
	}
	if (restricted) {
		const why = passed(payerlessFrom) ? '결제 담당이 없어 ' : passed(dunningFrom) ? '결제가 밀려 ' : ''
		const since = passed(payerlessFrom) ? payerlessFrom : passed(dunningFrom) ? dunningFrom : undefined
		return said(
			`이 워크스페이스는 ${from(since)}${why}제한되었습니다.`,
			`${grows}을 할 수 없습니다. 보기, 내보내기, 지급·반납은 그대로입니다. 결제를 정리하면 다시 할 수 있습니다.${becomesReadOnly}`,
		)
	}
	if (dunning !== undefined) {
		const until = dunningFrom !== undefined ? `${fmt(dunningFrom, 'date')}까지 결제되지 않으면 ` : ''
		return said('이 워크스페이스를 청구한 청구서의 결제가 실패했습니다.', `${until}제한되어 ${grows}을 할 수 없게 됩니다.${becomesReadOnly}`)
	}
	return said('이 워크스페이스에는 결제 담당이 없습니다.', `${from(payerlessFrom)}제한되어 ${grows}을 할 수 없게 됩니다.${becomesReadOnly}`)
}
