/**
 * The reports (design 9.14): what the people who run the register read of
 * it, added up by the server -- what there is, what is out, how what may be
 * booked was used, what the counts found, and how the stock moved. A table
 * each, and its CSV.
 *
 * A period is days on the workspace's wall, the last one included, whatever
 * zone the browser is in: the server is asked from the first day's start and
 * before the day after the last.
 *
 * @module
 */

import { Pagination } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'

import type { AssetCensusRow } from '../../../gen/loft/asset_svc_pb.js'
import type { Timestamp } from '@bufbuild/protobuf/wkt'
import { AssetService, BookableService, CustodyService, InventoryCountService, StockService, at, dateInput, download, errorText, fmt, fromInput, idStr, raw, shift, ts, wall } from '../../api.js'
import { usePages } from '../../app/hooks.js'
import { useToast } from '../../app/toasts.js'
import { loaded, optionsOf, type Loaded } from '../../app/view.js'
import ReasonDialog from '../../components/reason-dialog.view.js'
import { reasoned } from '../../reason.js'
import { useRpc } from '../../rpc.js'
import { countWord, custodyKindWord, findingWord, kindWord, resolutionWord, statusWord, word } from '../../words.js'
import ReportView, { type Days } from './report.view.js'
import ReportsView from './reports.view.js'
import CensusView, { type CensusRow } from './tabs/census.view.js'
import CountsView from './tabs/counts.view.js'
import FlowView from './tabs/flow.view.js'
import LoansView from './tabs/loans.view.js'
import UsageView from './tabs/usage.view.js'

const tabs = [
	{ id: 'assets', label: '자산 현황' },
	{ id: 'loans', label: '대여 현황' },
	{ id: 'bookings', label: '예약 이용률' },
	{ id: 'counts', label: '실사 결과' },
	{ id: 'stock', label: '재고 소모' },
]

export function Reports(): ReactNode {
	const [sp, setSp] = useSearchParams()
	const asked = sp.get('tab') ?? 'assets'
	const tab = tabs.some((t) => t.id === asked) ? asked : 'assets'
	return (
		<ReportsView tabs={tabs} tab={tab} onTab={(id) => setSp({ tab: id })}>
			{tab === 'assets' && <Census />}
			{tab === 'loans' && <Loans />}
			{tab === 'bookings' && <Bookings />}
			{tab === 'counts' && <Counts />}
			{tab === 'stock' && <Flow />}
		</ReportsView>
	)
}

type Sheet = { data: Uint8Array; name: string; contentType: string }

/** Asks the server for a report's file and hands it to the browser. */
function useSave(): (get: () => Promise<Sheet>) => Promise<boolean> {
	const toast = useToast()
	return async (get) => {
		try {
			const v = await get()
			download(v.data, v.name, v.contentType)
			return true
		} catch (err) {
			toast(errorText(err), 'bad')
			return false
		}
	}
}

/** What a report's frame says of its read: on its way, refused, or of nothing. */
function stateOf(q: { state: string }, v: Loaded<{ rows: unknown[] }>, empty: string): { error?: string; pending: boolean; busy: boolean; empty?: string } {
	return {
		error: v.error,
		pending: v.data === undefined && v.error === undefined,
		busy: q.state === 'pending',
		empty: v.data?.rows.length === 0 ? empty : undefined,
	}
}

function today(): { y: number; m: number; d: number } {
	const w = wall(new Date())
	return { y: w.y, m: w.m, d: w.d }
}

/** The last `n` days, today among them. */
function lastDays(n: number): Days {
	const t = today()
	return { from: dateInput(at(t.y, t.m, t.d - n + 1)), to: dateInput(at(t.y, t.m, t.d)) }
}

/** The last year, today among them. */
function lastYear(): Days {
	const t = today()
	return { from: dateInput(at(t.y - 1, t.m, t.d + 1)), to: dateInput(at(t.y, t.m, t.d)) }
}

/** The periods a press sets. */
function quick(): { label: string; days: Days }[] {
	const t = today()
	return [
		{ label: '지난 30일', days: lastDays(30) },
		{ label: '이번 달', days: { from: dateInput(at(t.y, t.m, 1)), to: dateInput(at(t.y, t.m + 1, 0)) } },
		{ label: '지난달', days: { from: dateInput(at(t.y, t.m - 1, 1)), to: dateInput(at(t.y, t.m, 0)) } },
	]
}

/** What a request says of a period: the first day's start, and the day after the last. */
function span(d: Days): { dateFrom?: Timestamp; dateTo?: Timestamp } {
	const first = fromInput(d.from)
	const last = fromInput(d.to)
	if (Number.isNaN(first.getTime()) || Number.isNaN(last.getTime())) return {}
	return { dateFrom: ts(first), dateTo: ts(shift(last, 1)) }
}

/** What a period was read as, for a person; nothing where there is nothing in it. */
function said(d: { dateFrom?: Timestamp; dateTo?: Timestamp; rows: unknown[] } | undefined): string | undefined {
	if (d?.dateFrom === undefined || d.dateTo === undefined || d.rows.length === 0) return undefined
	const last = new Date(Number(d.dateTo.seconds) * 1000 - 1)
	return `${fmt(d.dateFrom, 'date')} ~ ${fmt(last, 'date')}`
}

function n(v: bigint | number): string {
	return Number(v).toLocaleString('ko-KR')
}

/** The statuses a census counts by, in the order a person reads them. */
const statuses = ['ordered', 'active', 'in_repair', 'lost', 'retired', 'disposed']

function Census(): ReactNode {
	const [by, setBy] = useState('type')
	const [kind, setKind] = useState('item')
	const q = useRpc(AssetService.method.census, { by, kind })
	const save = useSave()
	const row = (r: AssetCensusRow): CensusRow => ({
		id: idStr(r.id) || r.name,
		name: r.name,
		path: r.path.map((v) => `${v} › `).join(''),
		tag: r.tag,
		total: n(r.total),
		within: n(r.within),
		counts: statuses.map((s) => n(r.statuses[s] ?? 0)),
	})
	const d = loaded(q, (v) => v)
	const pages = usePages(d.data?.rows ?? [], 100)
	return (
		<ReportView
			title="자산 현황"
			about="지금 등록된 자산을 상태별로 셉니다. 위치별은 무엇 안에 있든 그것이 있는 가장 가까운 공간에 셉니다(컴퓨터에 장착한 부품은 그 컴퓨터가 있는 방)."
			onDownload={() => void save(() => raw.asset.exportCensus({ by, kind }))}
			filters={[
				{
					label: '기준',
					value: by,
					options: [
						{ value: 'type', label: '유형별' },
						{ value: 'location', label: '위치별' },
					],
					onChoose: setBy,
				},
				{ label: '종류', value: kind, options: optionsOf(kindWord), onChoose: setKind },
			]}
			summary={d.data === undefined || d.data.rows.length === 0 ? undefined : `${fmt(d.data.dateAsOf)} 기준 ${n(d.data.total?.total ?? 0)}개`}
			{...stateOf(q, d, '셀 자산이 없습니다.')}
		>
			{d.data !== undefined && d.data.rows.length > 0 && (
				<>
					<CensusView
						places={d.data.by === 'location'}
						statuses={statuses.map((s) => word(statusWord, s))}
						rows={pages.rows.map(row)}
						total={d.data.total === undefined ? undefined : row(d.data.total)}
					/>
					<Pagination zeroBased page={pages.page} pages={pages.pages} onPageChange={pages.onPage} />
				</>
			)}
		</ReportView>
	)
}

function Loans(): ReactNode {
	const [kind, setKind] = useState('')
	const [late, setLate] = useState('')
	const [page, setPage] = useState(0)
	const [asking, setAsking] = useState(false)
	const save = useSave()
	const size = 50
	const ask = { kind, overdue: late === 'overdue' }
	const q = useRpc(CustodyService.method.outstanding, { ...ask, size, offset: page * size })
	const narrow = (set: (v: string) => void) => (v: string) => {
		set(v)
		setPage(0)
	}
	const d = loaded(q, (v) => v)
	return (
		<>
			<ReportView
				title="대여 현황"
				about="지금 나가 있는 것 하나하나와 가진 사람, 반납 기한이 지났는지입니다. 연체는 워크스페이스의 날짜로 셉니다."
				onDownload={() => setAsking(true)}
				filters={[
					{ label: '구분', value: kind, options: [{ value: '', label: '지급·대여 모두' }, ...optionsOf(custodyKindWord)], onChoose: narrow(setKind) },
					{
						label: '기한',
						value: late,
						options: [
							{ value: '', label: '기한 상관없이' },
							{ value: 'overdue', label: '반납 기한 지난 것만' },
						],
						onChoose: narrow(setLate),
					},
				]}
				summary={
					d.data === undefined
						? undefined
						: `나가 있는 지급·대여 ${n(d.data.custodies)}건 (기한 지남 ${n(d.data.overdue)}건) · 가진 사람 ${n(d.data.people)}명 · 자산 ${n(d.data.assets)}개 · 재고 ${n(d.data.stocks)}줄`
				}
				{...stateOf(q, d, '나가 있는 것이 없습니다.')}
			>
				{d.data !== undefined && d.data.rows.length > 0 && (
					<LoansView
						rows={d.data.rows.map((r) => ({
							id: idStr(r.lineId),
							href: `/custody/${idStr(r.custodyId)}`,
							who: r.partyName,
							kind: word(custodyKindWord, r.kind),
							tag: r.assetTag,
							what: r.assetName || r.stockName,
							quantity: `${n(r.quantity)}${r.unit === '' ? '' : ` ${r.unit}`}`,
							issued: fmt(r.dateIssued, 'date'),
							due: r.dateDue === undefined ? '-' : fmt(r.dateDue),
							late: !r.overdue ? undefined : r.overdueDays > 0 ? `${n(r.overdueDays)}일` : '오늘',
							acknowledged: r.acknowledged,
						}))}
					/>
				)}
				<Pagination zeroBased page={page} pages={Math.max(1, Math.ceil((d.data?.total ?? 0) / size))} onPageChange={setPage} />
			</ReportView>
			{/* It names people, so it says what for. */}
			{asking && (
				<ReasonDialog
					title="대여 현황 내려받기"
					onClose={() => setAsking(false)}
					onReason={(why) => save(() => raw.custody.exportOutstanding(ask, reasoned(why)))}
				/>
			)}
		</>
	)
}

function hours(m: bigint): string {
	return (Number(m) / 60).toFixed(1)
}

type Used = { reservations: number; used: number; noShows: number; bookedMinutes: bigint; usedMinutes: bigint; handedOut: number; handedOutMinutes: bigint }

function used(v: Used) {
	return {
		reservations: n(v.reservations),
		used: n(v.used),
		noShows: n(v.noShows),
		booked: hours(v.bookedMinutes),
		usedFor: hours(v.usedMinutes),
		share: v.bookedMinutes > 0n ? `${Math.round((100 * Number(v.usedMinutes)) / Number(v.bookedMinutes))}%` : '-',
		handed: n(v.handedOut),
		handedFor: hours(v.handedOutMinutes),
	}
}

function Bookings(): ReactNode {
	const [days, setDays] = useState(() => lastDays(30))
	const q = useRpc(BookableService.method.usage, span(days))
	const save = useSave()
	const d = loaded(q, (v) => v)
	const total = (d.data?.rows ?? []).reduce<Used>(
		(a, r) => ({
			reservations: a.reservations + r.reservations,
			used: a.used + r.used,
			noShows: a.noShows + r.noShows,
			bookedMinutes: a.bookedMinutes + r.bookedMinutes,
			usedMinutes: a.usedMinutes + r.usedMinutes,
			handedOut: a.handedOut + r.handedOut,
			handedOutMinutes: a.handedOutMinutes + r.handedOutMinutes,
		}),
		{ reservations: 0, used: 0, noShows: 0, bookedMinutes: 0n, usedMinutes: 0n, handedOut: 0, handedOutMinutes: 0n },
	)
	return (
		<ReportView
			title="예약 이용률"
			about="기간 안에 시작한 예약 가운데 시간을 약속받은 것(확정·이용 중·완료·노쇼)을 셉니다. 이용 시간은 체크인이나 수령부터 반납이나 끝낸 때까지입니다. 풀은 수량만큼 곱합니다. 예약 없이 나감은 같은 기간에 예약 없이 지급·대여한 것과 건넨 때부터 반납까지(나가 있으면 지금까지)의 시간이고, 예약의 숫자에는 넣지 않습니다."
			onDownload={() => void save(() => raw.bookable.exportUsage(span(days)))}
			period={{ days, onDays: setDays, quick: quick() }}
			summary={said(d.data)}
			{...stateOf(q, d, '예약할 수 있는 자원이 없습니다.')}
		>
			{d.data !== undefined && d.data.rows.length > 0 && (
				<UsageView
					rows={d.data.rows.map((r) => ({
						id: idStr(r.resourceId),
						href: `/assets/${idStr(r.resourceId)}`,
						tag: r.tag,
						name: r.name,
						units: r.units,
						kind: word(kindWord, r.kind),
						...used(r),
					}))}
					total={used(total)}
				/>
			)}
		</ReportView>
	)
}

function Counts(): ReactNode {
	const [days, setDays] = useState(() => lastYear())
	const q = useRpc(InventoryCountService.method.results, span(days))
	const save = useSave()
	const d = loaded(q, (v) => v)
	return (
		<ReportView
			title="실사 결과"
			about="기간 안에 시작한 실사마다 무엇을 찾았는지와, 차이(위치 다름·미발견·미등록)를 어떻게 처리했는지입니다. 분실 처리가 손실입니다."
			onDownload={() => void save(() => raw.count.exportResults(span(days)))}
			period={{ days, onDays: setDays, quick: [...quick(), { label: '지난 1년', days: lastYear() }] }}
			summary={said(d.data)}
			{...stateOf(q, d, '이 기간에 시작한 실사가 없습니다.')}
		>
			{d.data !== undefined && d.data.rows.length > 0 && (
				<CountsView
					columns={[
						...['seen', 'misplaced', 'missing', 'unknown'].map((v) => word(findingWord, v)),
						...['moved', 'lost', 'ignored', 'open'].map((v) => word(resolutionWord, v)),
					]}
					rows={d.data.rows.map((r) => ({
						id: idStr(r.countId),
						href: `/counts/${idStr(r.countId)}`,
						name: r.name,
						scope: r.scopeName,
						status: word(countWord, r.status),
						started: fmt(r.dateStarted, 'date'),
						numbers: [
							...[r.seen, r.misplaced, r.missing, r.unknown, r.moved].map((v) => ({ value: n(v) })),
							{ value: n(r.lost), tone: r.lost > 0 ? ('danger' as const) : undefined },
							{ value: n(r.ignored) },
							{ value: n(r.unsettled), tone: r.unsettled > 0 ? ('warning' as const) : undefined },
						],
					}))}
				/>
			)}
		</ReportView>
	)
}

function Flow(): ReactNode {
	const [days, setDays] = useState(() => lastDays(30))
	const q = useRpc(StockService.method.flow, span(days))
	const save = useSave()
	const d = loaded(q, (v) => v)
	const signed = (v: bigint): string => (v > 0n ? `+${n(v)}` : n(v))
	return (
		<ReportView
			title="재고 소모"
			about="재고마다 기간 처음과 끝의 수량, 그 사이에 들어오고 나간 것입니다. 단위가 재고마다 다르므로 재고끼리 더하지 않습니다."
			onDownload={() => void save(() => raw.stock.exportFlow(span(days)))}
			period={{ days, onDays: setDays, quick: quick() }}
			summary={said(d.data)}
			{...stateOf(q, d, '재고 품목이 없습니다.')}
		>
			{d.data !== undefined && d.data.rows.length > 0 && (
				<FlowView
					rows={d.data.rows.map((r) => ({
						id: idStr(r.stockId),
						name: r.name,
						unit: r.unit,
						where: r.spaceName,
						opening: n(r.opening),
						received: n(r.received),
						returned: n(r.returned),
						transferredIn: n(r.transferredIn),
						consumed: n(r.consumed),
						issued: n(r.issued),
						transferredOut: n(r.transferredOut),
						converted: n(r.converted),
						adjusted: signed(r.adjustedUp - r.adjustedDown),
						closing: n(r.closing),
					}))}
				/>
			)}
		</ReportView>
	)
}
