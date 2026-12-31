/**
 * How a workspace is paid for (design 7.9, levyan#14), in its settings for the
 * people who run it: what levyan, the billing service, says of it, relayed by
 * `loft.PaymentService` and kept nowhere here. Who pays for it, the credit
 * levyan's operator granted it, what it has used this period and what that
 * would come to -- with the allowances and the pools the operator gave it, and
 * what each line was given and took -- its statements, and its owner asking a
 * member to pay.
 *
 * What a payer does with what it pays with -- its billing accounts, the
 * checkout, an offer answered, its invoices -- is not here: it is where a
 * payer pays, the portal's (#326), and nothing here links to it (D81). What
 * levyan's operator gives (levyan#43, design 7.11) is only shown here:
 * nothing grants any of it.
 *
 * What the frame says of it above every page is `billing-banner.tsx`'s, and
 * the words of both are `billing-words.ts`'s.
 *
 * @module
 */

import { useMemo, useState, type ReactNode } from 'react'

import { BillingLineKind, type BillingCredit, type BillingPayer, type BillingUsage } from '../../../gen/loft/payment_pb.js'
import { HolderService, PaymentService, dateOf, fmt, idBytes, idStr, money } from '../../api.js'
import { loaded } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useAct, useRpc } from '../../rpc.js'
import type { Session } from '../../session.js'
import { allowanceText, collectionDo, collectionWord, creditText, dunningSaid, lineText, meterUnit, micros, periodText, poolText, soonGone } from './billing-words.js'
import StatementView from './dialogs/statement.view.js'
import CreditView from './tabs/credit.view.js'
import OfferView from './tabs/offer.view.js'
import PayerView, { type PayerViewProps } from './tabs/payer.view.js'
import StatementsView from './tabs/statements.view.js'
import UsageView, { type Usage } from './tabs/usage.view.js'

/** A member who signs in: what they are called, and told apart by (D54). */
type Member = { name: string; called: string; leaving: boolean }

/**
 * The workspace's members, by their identifier: the holder at roster each is
 * (D85), which levyan names a payer by.
 */
function useMembers(): Map<string, Member> {
	const c = useCatalog()
	const holders = useRpc(HolderService.method.list, { size: 500 })
	return useMemo(() => {
		const out = new Map<string, Member>()
		for (const h of holders.data?.items ?? []) {
			const id = idStr(h.id)
			const party = c.parties.find((p) => idStr(p.holder?.id) === id)
			const name = party?.name || h.name || h.alias
			out.set(id, { name, called: (party !== undefined && c.called(party.id)) || name, leaving: h.dateLeft !== undefined })
		}
		return out
	}, [holders.data, c])
}

export function PaymentTab(props: { session: Session }): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const me = props.session.id
	const payer = useRpc(PaymentService.method.getPayer, {})
	const usage = useRpc(PaymentService.method.getUsage, {})
	const statements = useRpc(PaymentService.method.listStatements, {})
	const members = useMembers()
	const [open, setOpen] = useState<string>()

	const nameOf = (account: string): string => {
		if (account === '') return ''
		if (account === me) return '나'
		return members.get(account)?.name ?? '이 워크스페이스에 없는 사람'
	}
	const p = payer.data?.payer
	const pays = [p?.current?.account, p?.next?.account]
	const credits = p?.credits ?? []
	const now = new Date()
	const statement = statements.data?.statements.find((s) => s.id === open)

	return (
		<>
			<PayerView payer={loaded(payer, (v) => payerSaid(v.payer, nameOf, now))} />
			{c.may(PaymentService.method.offer) && payer.data !== undefined && (
				<OfferView
					members={[...members.entries()].filter(([id, m]) => !m.leaving && !pays.includes(id)).map(([id, m]) => ({ value: id, label: id === me ? `${m.called} (나)` : m.called }))}
					mine={pays.includes(me)}
					onOffer={(id) => act(PaymentService.method.offer, { holder: idBytes(id) }, { ok: `${members.get(id)?.name}님에게 결제 담당을 제안했습니다.` })}
				/>
			)}
			{credits.length > 0 && <CreditView credits={credits.map((v) => ({ id: v.id, text: creditText(v), soon: soonGone(v, now) }))} />}
			<UsageView usage={loaded(usage, (v) => (v.usage === undefined ? null : usageSaid(v.usage, credits)))} />
			<StatementsView
				statements={loaded(statements, (v) =>
					v.statements.map((s) => ({ id: s.id, period: periodText(s.period), total: money(s.total, s.currency), closed: fmt(s.dateClosed, 'date') })),
				)}
				onOpen={setOpen}
			/>
			{/* What the allowances gave and the pools took then. */}
			{statement !== undefined && (
				<StatementView
					period={periodText(statement.period)}
					lines={statement.lines.map((l, i) => lineText(l, i, statement.currency))}
					total={money(statement.total, statement.currency)}
					closed={fmt(statement.dateClosed, 'date')}
					onClose={() => setOpen(undefined)}
				/>
			)}
		</>
	)
}

/** Who pays, as levyan says it. */
function payerSaid(p: BillingPayer | undefined, nameOf: (account: string) => string, now: Date): NonNullable<PayerViewProps['payer']['data']> {
	if (p === undefined || (p.current === undefined && p.next === undefined && p.offer === undefined && p.datePayerless === undefined && p.dunning.length === 0)) {
		return { known: false, facts: [], troubles: [] }
	}
	const restricted = dateOf(p.dateRestricted)
	const readOnly = dateOf(p.dateReadonly)
	const payerless = [
		`${fmt(p.datePayerless, 'date')}부터 결제 담당이 없습니다.`,
		restricted === undefined ? '' : `${fmt(restricted, 'date')}부터 ${restricted <= now ? '제한되었습니다' : '제한됩니다'}.`,
		readOnly === undefined ? '' : readOnly <= now ? `${fmt(readOnly, 'date')}부터 읽기 전용입니다.` : `${fmt(readOnly, 'date')}부터는 읽기 전용이 됩니다.`,
		'구성원에게 결제 담당을 제안하고, 그 사람이 받아들이면 풀립니다.',
	]
	return {
		known: true,
		facts: [
			...(p.current === undefined
				? []
				: [
						{
							label: '지금 내는 사람',
							value: `${nameOf(p.current.account)} · ${fmt(p.current.dateStart, 'date')}부터${p.current.dateEnd !== undefined ? ` ${fmt(p.current.dateEnd, 'date')}까지` : ''}`,
						},
					]),
			...(p.next === undefined ? [] : [{ label: '다음 기간부터', value: nameOf(p.next.account) }]),
			...(p.offer === undefined ? [] : [{ label: '제안', value: `${nameOf(p.offer.account)} · ${fmt(p.offer.dateOffered, 'date')}에 제안함` }]),
		],
		collection: p.collection && collectionWord[p.collection.state],
		asks: p.collection && collectionDo[p.collection.state],
		troubles: [
			...(p.datePayerless === undefined ? [] : [payerless.filter((v) => v !== '').join(' ')]),
			...p.dunning.map((d) => `이 워크스페이스를 청구한 청구서의 ${dunningSaid(d)} 결제 담당이 정리할 수 있습니다.`),
		],
	}
}

/**
 * What the workspace used this period and what that would come to: what
 * levyan's operator gave it beyond what its prices include, in force this
 * period (levyan's `docs/apps.md`, 7) -- each allowance, more of a meter each
 * period, and each pool, what the periods closed left of it -- and on each
 * line what that gave and took; and the estimate, which is after both and
 * before any credit: an invoice spends that as it is finalized, and the page
 * says so where the workspace has some.
 */
function usageSaid(u: BillingUsage, credits: BillingCredit[]): Usage {
	const start = dateOf(u.period?.dateStart)
	const unitOf = (meter: string): string => u.lines.find((l) => l.meter === meter)?.unit ?? meterUnit[meter] ?? ''
	// What this period takes of each pool: of its own lines -- what a
	// correction's say is what the period it corrects takes now, which the
	// pool's `left` was told of when that period closed.
	const takes = new Map<string, bigint>()
	for (const l of u.lines) {
		if (l.kind === BillingLineKind.CORRECTION) continue
		for (const t of l.pools) takes.set(t.pool, (takes.get(t.pool) ?? 0n) + micros(t.taken))
	}
	// Of the estimate's currency alone: two are never added together.
	const left = credits.filter((c) => c.currency === u.currency).reduce((n, c) => n + c.left, 0n)
	const priced = u.currency !== ''
	return {
		period: periodText(u.period),
		asOf: fmt(u.dateAsOf),
		gifts: [
			...u.allowances.map((a) => ({ id: a.id, text: allowanceText(a, unitOf(a.meter), start), out: false })),
			...u.pools.map((v) => ({ id: v.id, ...poolText(v, unitOf(v.meter), takes.get(v.id) ?? 0n, start) })),
		],
		lines: u.lines.map((l, i) => lineText(l, i, u.currency)),
		total: priced ? money(u.total, u.currency) : undefined,
		credit: priced && left > 0n ? money(left, u.currency) : undefined,
	}
}
