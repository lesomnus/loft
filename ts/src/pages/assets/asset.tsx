import { Alert, DetailPage, Skeleton } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import type { Asset } from '../../../gen/loft/asset_pb.js'
import type { TimelineEntry } from '../../../gen/loft/asset_svc_pb.js'
import type { CalendarEntry } from '../../../gen/loft/booking_svc_pb.js'
import {
	AssetService,
	AttachmentService,
	BookableService,
	CustodyLineService,
	CustodyService,
	LabelService,
	PermissionService,
	ReservationService,
	WorkOrderService,
	dateOf,
	errorText,
	fmt,
	fromInput,
	idBytes,
	idStr,
	localInput,
	minute,
	raw,
	readFile,
	ref,
	sameId,
	ts,
} from '../../api.js'
import { useToast } from '../../app/toasts.js'
import { loaded, mark, optionsOf } from '../../app/view.js'
import { modelName, useCatalog } from '../../catalog.js'
import { leaving, useMemberships } from '../../memberships.js'
import { useAssetSearch, useAssets, usePartyOptions, useSpaceOptions } from '../../app/choices.js'
import { plugins } from '../../plugins.js'
import { Live, useAct, useRpc } from '../../rpc.js'
import { conditionWord, kindWord, labelWord, markWord, modeWord, outOfUse, reservationWord, statusWord, workKindWord, workStatusWord } from '../../words.js'
import { NewCustody } from '../custody/new-custody.js'
import { EntryDialog } from '../reservations/entry-dialog.js'
import { NewWorkOrder } from '../work/new-work-order.js'
import AssetView, { type Fact } from './asset.view.js'
import AssignView from './dialogs/assign.view.js'
import BindView from './dialogs/bind.view.js'
import BookableView from './dialogs/bookable.view.js'
import ChangeView from './dialogs/change.view.js'
import CorrectView from './dialogs/correct.view.js'
import EraseView from './dialogs/erase.view.js'
import MoveView from './dialogs/move.view.js'
import RelateView from './dialogs/relate.view.js'
import UploadView from './dialogs/upload.view.js'
import BookingsView from './tabs/bookings.view.js'
import FilesView from './tabs/files.view.js'
import HistoryView, { type HistoryEntry } from './tabs/history.view.js'
import InsideView from './tabs/inside.view.js'
import LabelsView from './tabs/labels.view.js'
import WorkView from './tabs/work.view.js'

export function AssetPage(): ReactNode {
	const { id = '' } = useParams()
	const bytes = idBytes(id)
	// Whatever somebody else does to it -- a move, a hand-over, a status, what
	// is put in it -- is written to its row, so the page follows the row.
	return (
		<Live key={id} watch={AssetService.method.watch} ids={[bytes]}>
			<AssetRead id={bytes} />
		</Live>
	)
}

function AssetRead(props: { id: Uint8Array }): ReactNode {
	const a = useRpc(AssetService.method.get, { ref: ref(props.id) })
	if (a.data !== undefined) return <AssetShown a={a.data} />
	return (
		<DetailPage aria-busy={a.state !== 'error'}>
			{a.state === 'error' ? <Alert tone="danger">{errorText(a.error)}</Alert> : <Skeleton variant="rect" height={320} />}
		</DetailPage>
	)
}

type Open = 'move' | 'change' | 'assign' | 'relate' | 'custody' | 'work' | 'bookable' | 'bind' | 'erase'

function AssetShown(props: { a: Asset }): ReactNode {
	const a = props.a
	const c = useCatalog()
	const act = useAct()
	const go = useNavigate()
	const [tab, setTab] = useState('timeline')
	const [open, setOpen] = useState<Open>()
	const close = () => setOpen(undefined)
	const type = c.type(a.type?.id)
	const attributes = type?.spec?.attributes ?? []
	const manage = c.may(AssetService.method.assign)
	const bookable = c.bookable(a.id)
	const id = idStr(a.id)
	const print = `/labels/print?assets=${id}`

	const pp = { a, type, model: c.model(a.model?.id), manage }
	const extra = plugins.filter((p) => p.matches(pp))
	const tabs = [
		{ id: 'timeline', label: '이력' },
		...extra.flatMap((p) => (p.tab === undefined ? [] : [{ id: `plugin:${p.id}`, label: p.tab.title }])),
		...(a.kind === 'item' ? [] : [{ id: 'inside', label: a.kind === 'space' ? '안에 있는 것' : '구성' }]),
		...(bookable === undefined ? [] : [{ id: 'bookings', label: '예약' }]),
		{ id: 'work', label: '작업' },
		{ id: 'files', label: '첨부' },
		{ id: 'labels', label: '라벨' },
	]

	const space = c.space(a.parentId)
	const holder = useAssets([a.parentId.length === 0 || space !== undefined ? undefined : a.parentId]).get(idStr(a.parentId))
	const stewards = useStewards(a)
	const handover = useHandover(a)
	const members = useMemberships(a.id)
	const spaces = useSpaceOptions()
	const parties = usePartyOptions(['person', 'team', 'org'])
	const search = useAssetSearch({ exclude: [a.id] })

	const facts: Fact[] = [
		a.parentId.length === 0
			? { label: '위치', value: '-' }
			: { label: '위치', value: space !== undefined ? c.path(space.id) : holder === undefined ? '…' : `${holder.tag} ${holder.name}`, href: `/assets/${idStr(a.parentId)}` },
		...(a.placementMode === '' || a.placementMode === 'located' ? [] : [{ label: '배치', value: `${modeWord[a.placementMode] ?? a.placementMode}${a.slot ? ` · ${a.slot}` : ''}` }]),
		{ label: '사용자', value: c.called(a.custodian?.id) || '-' },
		...stewards,
		...(a.serial === '' ? [] : [{ label: '시리얼', value: a.serial, code: true }]),
		{ label: '취득일', value: fmt(a.dateAcquired, 'date') },
		{ label: '등록', value: fmt(a.dateCreated, 'date') },
		...attributes.map((d) => ({ label: d.label || d.key, value: a.attributes[d.key] === undefined ? '-' : `${a.attributes[d.key]}${d.unit ? ` ${d.unit}` : ''}` })),
		...Object.entries(a.attributes)
			.filter(([k]) => !attributes.some((d) => d.key === k))
			.map(([label, value]) => ({ label, value })),
	]

	return (
		<>
			<AssetView
				tag={a.tag}
				name={a.name}
				kind={kindWord[a.kind] ?? a.kind}
				states={[mark(statusWord, a.status), mark(conditionWord, a.condition)]}
				what={[type?.name ?? '', a.model === undefined ? '' : modelName(c.model(a.model.id))].filter((v) => v !== '').join(' · ') || undefined}
				facts={facts}
				desc={a.desc}
				notes={extra.flatMap((p) => p.note?.(pp) ?? [])}
				print={print}
				tabs={tabs}
				tab={tab}
				onTab={setTab}
				onAcknowledge={
					handover === undefined ? undefined : () => void act(CustodyService.method.acknowledge, { ref: ref(handover) }, { ok: '인수를 확인했습니다.' })
				}
				onMove={c.may(AssetService.method.move) ? () => setOpen('move') : undefined}
				onChange={c.may(AssetService.method.setAttributes) ? () => setOpen('change') : undefined}
				onCustody={c.may(CustodyService.method.add) && a.kind === 'item' && a.custodian === undefined ? () => setOpen('custody') : undefined}
				onWork={() => setOpen('work')}
				workLabel={c.may(PermissionService.method.runWork) ? '작업 등록' : '고장 신고'}
				book={bookable !== undefined && !outOfUse.includes(a.status) ? `/reservations?resource=${id}` : undefined}
				onAssign={manage ? () => setOpen('assign') : undefined}
				onRelate={manage ? () => setOpen('relate') : undefined}
				onBookable={manage && c.may(BookableService.method.add) && bookable === undefined ? () => setOpen('bookable') : undefined}
				onBind={manage ? () => setOpen('bind') : undefined}
				onErase={manage ? () => setOpen('erase') : undefined}
			>
				{tab === 'timeline' && <History a={a} />}
				{tab === 'inside' && <Inside a={a} />}
				{tab === 'bookings' && bookable !== undefined && (
					<Live watch={BookableService.method.watch} ids={[bookable.id]}>
						<Bookings a={a} />
					</Live>
				)}
				{tab === 'work' && <Work a={a} />}
				{tab === 'files' && <Files a={a} />}
				{tab === 'labels' && <Labels a={a} print={print} />}
				{extra.map((p) => p.tab !== undefined && tab === `plugin:${p.id}` && <p.tab.View key={p.id} {...pp} />)}
			</AssetView>

			{open === 'move' && (
				<MoveView
					tag={a.tag}
					spaces={spaces}
					hows={optionsOf(modeWord)}
					search={search}
					onClose={close}
					onSubmit={async (v) => {
						const to = v.where === 'space' ? v.space : v.where === 'asset' ? v.asset : ''
						if (v.where !== 'out' && to === '') return false
						return (
							(await act(
								AssetService.method.move,
								{
									ref: ref(a.id),
									to: to === '' ? undefined : ref(idBytes(to)),
									mode: v.how,
									slot: v.slot,
									uFrom: Number(v.uFrom || 0),
									uTo: Number(v.uTo || 0),
									dateOccurred: v.at === '' ? undefined : ts(fromInput(v.at)),
									reason: v.reason,
								},
								{ ok: '옮겼습니다.' },
							)) !== undefined
						)
					}}
				/>
			)}
			{open === 'change' && (
				<ChangeView
					asset={{ name: a.name, tag: a.tag, status: a.status, condition: a.condition, serial: a.serial, desc: a.desc, attributes: { ...a.attributes } }}
					statuses={optionsOf(statusWord)}
					outOfUse={outOfUse}
					conditions={optionsOf(conditionWord)}
					attributes={attributes}
					memberOf={(members ?? []).map((m) => ({ id: idStr(m.id), name: m.name, required: m.required }))}
					onClose={close}
					onSubmit={async (v) => {
						const goes = v.status !== a.status && outOfUse.includes(v.status)
						// Not before it is known what it would leave.
						if (goes && members === undefined) return false
						const set: Record<string, string> = {}
						const clear: string[] = []
						for (const k of ['name', 'tag', 'status', 'condition', 'serial', 'desc'] as const) if (v[k] !== a[k]) set[k] = v[k]
						for (const [k, x] of Object.entries(v.attributes)) {
							if ((a.attributes[k] ?? '') === x) continue
							if (x === '') clear.push(`attr.${k}`)
							else set[`attr.${k}`] = x
						}
						if (Object.keys(set).length === 0 && clear.length === 0) return true
						return (
							(await act(
								AssetService.method.setAttributes,
								{ ref: ref(a.id), set, clear, dateOccurred: v.at === '' ? undefined : ts(fromInput(v.at)), reason: v.reason, leave: goes ? leaving(members ?? [], v.kept) : [] },
								{ ok: '바꿨습니다.' },
							)) !== undefined
						)
					}}
				/>
			)}
			{open === 'assign' && (
				<AssignView
					parties={parties}
					onClose={close}
					onSubmit={async (v) =>
						(await act(
							AssetService.method.assign,
							{ ref: ref(a.id), role: v.role, party: v.party === '' ? undefined : ref(idBytes(v.party)), dateOccurred: v.at === '' ? undefined : ts(fromInput(v.at)) },
							{ ok: v.party === '' ? '해제했습니다.' : '지정했습니다.' },
						)) !== undefined
					}
				/>
			)}
			{open === 'relate' && (
				<RelateView
					search={search}
					onClose={close}
					onSubmit={async (v) =>
						(await act(
							AssetService.method.relate,
							{ ref: ref(a.id), target: ref(idBytes(v.target)), kind: v.kind, required: v.required, end: v.end },
							{ ok: v.end ? '연결을 끊었습니다.' : '연결했습니다.' },
						)) !== undefined
					}
				/>
			)}
			{open === 'bookable' && (
				<BookableView
					usual={a.kind === 'space' ? { approval: false, hours: true, maxHours: '8', after: '0' } : { approval: false, hours: false, maxHours: '168', after: '10' }}
					pool={a.kind === 'group'}
					onClose={close}
					onSubmit={async (v) =>
						(await act(
							BookableService.method.add,
							{
								asset: ref(a.id),
								approval: v.approval,
								maxMinutes: Math.round(Number(v.maxHours) * 60),
								bufferAfter: Number(v.after),
								horizonDays: 90,
								hours: v.hours ? { ranges: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, fromMinute: 8 * 60, toMinute: 20 * 60 })) } : undefined,
							},
							{ ok: '이제 예약할 수 있습니다.' },
						)) !== undefined
					}
				/>
			)}
			{open === 'bind' && (
				<BindView
					onClose={close}
					onSubmit={async (code) => {
						const r = await act(LabelService.method.resolve, { code })
						if (r?.label === undefined) return false
						return (await act(LabelService.method.bind, { ref: ref(r.label.id), asset: ref(a.id) }, { ok: '라벨을 연결했습니다.' })) !== undefined
					}}
				/>
			)}
			{open === 'erase' && (
				<EraseView
					tag={a.tag}
					name={a.name}
					onClose={close}
					onSubmit={async () => {
						if ((await act(AssetService.method.erase, ref(a.id), { ok: '삭제했습니다.' })) === undefined) return false
						go('/assets')
						return true
					}}
				/>
			)}
			{/* Not on Nox yet; each comes with the page it is of. */}
			{open === 'custody' && <NewCustody assets={[a]} onClose={close} />}
			{open === 'work' && <NewWorkOrder asset={a} onClose={close} />}
		</>
	)
}

/**
 * The hand-over the person signed in is asked to say arrived, here: where
 * scanning it brings them (plan.md M4, 스캔 → 인수 확인). The hand-over's own
 * page and 내 정보 offer the same; this is the one a phone's camera opens.
 *
 * Only to that person, and only while it waits: what it was handed over in is
 * the line of a hand-over still out with this asset on it.
 */
function useHandover(a: Asset): Uint8Array | undefined {
	const c = useCatalog()
	const mine = a.custodian !== undefined && sameId(a.custodian.id, c.me.party?.id)
	const lines = useRpc(CustodyLineService.method.list, mine ? { filters: [{ asset: ref(a.id) }], size: 50 } : null)
	const out = mine ? lines.data?.items.find((l) => l.dateReturned === undefined && l.custody !== undefined) : undefined
	const held = useRpc(CustodyService.method.get, out?.custody !== undefined ? { ref: ref(out.custody.id) } : null)
	const x = held.data
	if (out === undefined || x === undefined || !sameId(x.id, out.custody?.id) || x.status !== 'open' || x.dateAcknowledged !== undefined) return undefined
	return x.id
}

/** Owner and manager are stewardships, read off the timeline's open rows. */
function useStewards(a: Asset): Fact[] {
	const t = useRpc(AssetService.method.timeline, { ref: ref(a.id) })
	const now = Date.now()
	return (t.data?.entries ?? [])
		.filter(
			(e) =>
				e.kind === 'stewardship' &&
				e.dateSuperseded === undefined &&
				(dateOf(e.dateStart)?.getTime() ?? 0) <= now &&
				(e.dateEnd === undefined || (dateOf(e.dateEnd)?.getTime() ?? 0) > now) &&
				e.detail['role'] !== 'custodian',
		)
		.map((e) => ({ label: e.detail['role'] === 'owner' ? '소유' : '관리 담당', value: e.otherName }))
}

function History(props: { a: Asset }): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const [corrected, setCorrected] = useState(false)
	const [known, setKnown] = useState('')
	const [open, setOpen] = useState<TimelineEntry>()
	const t = useRpc(AssetService.method.timeline, {
		ref: ref(props.a.id),
		superseded: corrected,
		dateKnown: known === '' ? undefined : ts(fromInput(known)),
	})
	const keyed = (t.data?.entries ?? []).map((e, i) => ({ e, id: `${idStr(e.rowId)}${i}` }))
	const may = c.may(AssetService.method.correct)
	return (
		<>
			<HistoryView
				corrected={corrected}
				onCorrected={setCorrected}
				known={known}
				onKnown={setKnown}
				onCorrect={(id) => setOpen(keyed.find((v) => v.id === id)?.e)}
				entries={loaded(t, () =>
					keyed.map(({ e, id }) => ({
						id,
						kind: e.kind as HistoryEntry['kind'],
						what: `${e.summary}${e.reason === '' ? '' : ` — ${e.reason}`}${e.cause === '' ? '' : ` (${e.cause})`}`,
						when: `${fmt(e.dateStart)}${e.dateEnd === undefined ? '' : ` → ${fmt(e.dateEnd)}`}`,
						recorded: `${e.actor === '' ? '' : `${e.actor}, `}기록 ${fmt(e.dateRecorded)}`,
						corrected: e.dateSuperseded === undefined ? undefined : fmt(e.dateSuperseded),
						correctable: may && e.dateSuperseded === undefined && e.kind !== 'event',
					})),
				)}
			/>
			{open !== undefined && (
				<CorrectView
					what={open.summary}
					since={fmt(open.dateStart)}
					from={localInput(dateOf(open.dateStart))}
					onClose={() => setOpen(undefined)}
					onSubmit={async (v) =>
						(await act(
							AssetService.method.correct,
							{ ref: ref(props.a.id), rowId: open.rowId, retract: v.how === 'retract', dateStart: v.how === 'from' ? ts(fromInput(v.from)) : undefined, reason: v.reason },
							{ ok: '정정했습니다.' },
						)) !== undefined
					}
				/>
			)}
		</>
	)
}

function Inside(props: { a: Asset }): ReactNode {
	const c = useCatalog()
	const kids = useRpc(AssetService.method.list, { filters: [{ parentId: props.a.id }], size: 500 })
	const all = useRpc(AssetService.method.search, { within: ref(props.a.id), size: 1 })
	return (
		<InsideView
			total={all.data?.total}
			all={`/assets?within=${idStr(props.a.id)}`}
			items={loaded(kids, (d) =>
				d.items.map((x) => ({
					id: idStr(x.id),
					tag: x.tag,
					name: x.name,
					how: [x.kind === 'item' ? '' : kindWord[x.kind], modeWord[x.placementMode] ?? '', x.slot, x.custodian === undefined ? '' : c.called(x.custodian.id)].filter((v) => v !== '').join(' · '),
				})),
			)}
		/>
	)
}

/** What books the asset in the next sixty days, each opening as it does wherever it is listed (D45). */
function Bookings(props: { a: Asset }): ReactNode {
	const now = minute()
	const [open, setOpen] = useState<CalendarEntry>()
	const cal = useRpc(ReservationService.method.calendar, {
		resources: [ref(props.a.id)],
		dateFrom: ts(now),
		dateTo: ts(new Date(now.getTime() + 60 * 86400_000)),
	})
	return (
		<>
			<BookingsView
				calendar={`/reservations?resource=${idStr(props.a.id)}`}
				onOpen={(id) => setOpen(cal.data?.entries.find((e) => idStr(e.reservation?.id) === id))}
				bookings={loaded(cal, (d) =>
					d.entries.map((e) => ({
						id: idStr(e.reservation?.id),
						name: e.reservation?.name ?? '',
						when: `${fmt(e.reservation?.dateStart)} – ${fmt(e.reservation?.dateEnd, 'time')}`,
						who: e.partyName,
						state: mark(reservationWord, e.reservation?.status ?? ''),
						wrong: markWord(e) || undefined,
					})),
				)}
			/>
			{open !== undefined && <EntryDialog e={open} onClose={() => setOpen(undefined)} />}
		</>
	)
}

function Work(props: { a: Asset }): ReactNode {
	const ws = useRpc(WorkOrderService.method.list, { filters: [{ asset: ref(props.a.id) }], size: 100 })
	return (
		<WorkView
			orders={loaded(ws, (d) =>
				d.items.map((w) => ({ id: idStr(w.id), kind: workKindWord[w.kind] ?? w.kind, name: w.name, when: fmt(w.dateStart ?? w.dateCreated, 'date'), state: mark(workStatusWord, w.status) })),
			)}
		/>
	)
}

function Files(props: { a: Asset }): ReactNode {
	const act = useAct()
	const toast = useToast()
	const [uploading, setUploading] = useState(false)
	const fs = useRpc(AttachmentService.method.list, { filters: [{ subjectId: props.a.id }], size: 100 })
	return (
		<>
			<FilesView
				files={loaded(fs, (d) => d.items.map((f) => ({ id: idStr(f.id), name: f.name, size: `${(Number(f.sizeBytes) / 1024).toFixed(0)} KB`, when: fmt(f.dateCreated, 'date') })))}
				onUpload={() => setUploading(true)}
				onOpen={async (id) => {
					try {
						const v = await raw.attachment.url({ ref: ref(idBytes(id)) })
						window.open(v.url, '_blank', 'noopener')
					} catch (err) {
						toast(errorText(err), 'bad')
					}
				}}
			/>
			{uploading && (
				<UploadView
					onClose={() => setUploading(false)}
					onSubmit={async (file) =>
						(await act(
							AttachmentService.method.upload,
							{ subjectId: props.a.id, name: file.name, contentType: file.type || 'application/octet-stream', data: await readFile(file) },
							{ ok: '올렸습니다.' },
						)) !== undefined
					}
				/>
			)}
		</>
	)
}

function Labels(props: { a: Asset; print: string }): ReactNode {
	const act = useAct()
	const ls = useRpc(LabelService.method.list, { filters: [{ subjectId: props.a.id }], size: 50 })
	return (
		<LabelsView
			tag={props.a.tag}
			print={props.print}
			labels={loaded(ls, (d) =>
				d.items.map((l) => ({ id: idStr(l.id), code: idStr(l.id).slice(0, 13), state: mark(labelWord, l.state), when: fmt(l.dateBound ?? l.dateCreated, 'date'), bound: l.state === 'bound' })),
			)}
			onUnbind={(id) => void act(LabelService.method.unbind, { ref: ref(idBytes(id)) }, { ok: '라벨을 떼었습니다.' })}
			onVoid={(id) => void act(LabelService.method.unbind, { ref: ref(idBytes(id)), void: true }, { ok: '라벨을 폐기했습니다.' })}
		/>
	)
}
