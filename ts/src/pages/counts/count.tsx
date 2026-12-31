import { Alert, DetailPage, Skeleton } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'

import type { CountFinding, InventoryCount } from '../../../gen/loft/count_pb.js'
import { CountFindingService, InventoryCountService, errorText, fmt, idBytes, idStr, ref } from '../../api.js'
import { useAssets, useSpaceOptions } from '../../app/choices.js'
import { usePages } from '../../app/hooks.js'
import { loaded, mark } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import ConfirmView from '../../components/confirm.view.js'
import { leaving, useMemberships } from '../../memberships.js'
import { Live, useAct, useRpc } from '../../rpc.js'
import { countWord, findingWord, resolutionWord } from '../../words.js'
import { Camera } from '../scan/camera.js'
import CountView, { type Filter } from './count.view.js'
import ResolveView from './dialogs/resolve.view.js'
import { useScans } from './queue.js'

export function CountPage(): ReactNode {
	const { id = '' } = useParams()
	// Every scan, reconcile and resolution -- anybody's -- is written to the
	// count's row too, so the page follows the row and reads its findings again.
	return (
		<Live key={id} watch={InventoryCountService.method.watch} ids={[idBytes(id)]}>
			<CountRead id={id} />
		</Live>
	)
}

function CountRead(props: { id: string }): ReactNode {
	const x = useRpc(InventoryCountService.method.get, { ref: ref(idBytes(props.id)) })
	if (x.data !== undefined) return <CountShown x={x.data} />
	return (
		<DetailPage aria-busy={x.state !== 'error'}>
			{x.state === 'error' ? <Alert tone="danger">{errorText(x.error)}</Alert> : <Skeleton variant="rect" height={320} />}
		</DetailPage>
	)
}

function CountShown(props: { x: InventoryCount }): ReactNode {
	const x = props.x
	const c = useCatalog()
	const act = useAct()
	const spaces = useSpaceOptions()
	const [at, setAt] = useState('')
	const [filter, setFilter] = useState<Filter | ''>('')
	const [ending, setEnding] = useState(false)
	const [resolving, setResolving] = useState<CountFinding>()
	const { scan, flush, queued } = useScans(idStr(x.id))
	const open = x.status === 'open'
	const runs = open && c.may(InventoryCountService.method.close)

	const findings = useRpc(CountFindingService.method.list, { filters: [{ count: ref(x.id) }], size: 500 })
	const items = findings.data?.items ?? []
	const assets = useAssets(items.map((f) => f.asset?.id))
	const named = (f: CountFinding): string => {
		if (f.asset === undefined) return '등록되지 않은 라벨'
		const a = assets.get(idStr(f.asset.id))
		return a === undefined ? '…' : `${a.tag} ${a.name}`
	}
	const is = (f: CountFinding, v: Filter) => (v === 'open' ? f.resolution === 'open' : f.kind === v)
	const { rows, ...pages } = usePages(filter === '' ? items : items.filter((f) => is(f, filter)))
	const count = (v: Filter) => items.filter((f) => is(f, v)).length

	return (
		<>
			<CountView
				name={x.name}
				state={mark(countWord, x.status)}
				facts={[c.path(x.scope?.id), `시작 ${fmt(x.dateStarted)}`, ...(x.dateClosed === undefined ? [] : [`종료 ${fmt(x.dateClosed)}`])].filter((v) => v !== '').join(' · ')}
				figures={[
					{ filter: 'seen', label: '확인', value: count('seen'), tone: 'success' },
					{ filter: 'misplaced', label: '위치 다름', value: count('misplaced'), tone: 'warning' },
					{ filter: 'missing', label: '미발견', value: count('missing'), tone: 'danger' },
					{ filter: 'unknown', label: '미등록', value: count('unknown'), tone: 'danger' },
					{ filter: 'open', label: '미처리', value: count('open') },
				]}
				filter={filter}
				onFilter={(v) => {
					setFilter(v)
					pages.onPage(0)
				}}
				findings={loaded(findings, () =>
					rows.map((f) => ({
						id: idStr(f.id),
						kind: mark(findingWord, f.kind),
						name: named(f),
						href: f.asset === undefined ? undefined : `/assets/${idStr(f.asset.id)}`,
						where:
							f.kind === 'misplaced'
								? `장부 ${c.path(f.expectedParentId) || '?'} / 발견 ${c.path(f.observedParentId) || '?'}`
								: f.kind === 'missing'
									? `장부상 ${c.path(f.expectedParentId) || '?'}`
									: undefined,
						when: fmt(f.dateSeen),
						resolution: mark(resolutionWord, f.resolution),
						resolvable: open && f.resolution === 'open' && c.may(InventoryCountService.method.resolve),
					})),
				)}
				{...pages}
				scanning={open ? { spaces, at, onAt: setAt, queued, onFlush: () => void flush(), onScan: (v) => void scan(v, at) } : undefined}
				camera={<Camera onCode={(v) => void scan(v, at)} />}
				onReconcile={runs ? () => void act(InventoryCountService.method.reconcile, { ref: ref(x.id) }, { ok: '대조했습니다. 못 찾은 자산이 표시됩니다.' }) : undefined}
				onEnd={runs ? () => setEnding(true) : undefined}
				onResolve={(id) => setResolving(items.find((f) => idStr(f.id) === id))}
			/>
			{ending && (
				<ConfirmView
					action="실사 종료"
					question="종료하면 더 스캔할 수 없습니다."
					onClose={() => setEnding(false)}
					onYes={async () => (await act(InventoryCountService.method.close, { ref: ref(x.id) }, { ok: '종료했습니다.' })) !== undefined}
				/>
			)}
			{resolving !== undefined && <Resolve key={idStr(resolving.id)} f={resolving} what={named(resolving)} onClose={() => setResolving(undefined)} />}
		</>
	)
}

function Resolve(props: { f: CountFinding; what: string; onClose: () => void }): ReactNode {
	const f = props.f
	const act = useAct()
	// Lost, it is offered to leave what it is a member of, as it is wherever
	// it goes out of use.
	const members = useMemberships(f.asset?.id)
	const moved = { value: 'moved', label: '발견된 위치로 옮김 (발견 시각 기준)' }
	const lost = { value: 'lost', label: '분실 처리' }
	const ignored = { value: 'ignored', label: '무시' }
	return (
		<ResolveView
			what={props.what}
			hows={f.kind === 'misplaced' ? [moved, ...(f.asset === undefined ? [] : [lost]), ignored] : f.asset === undefined ? [ignored] : f.kind === 'missing' ? [lost, ignored] : [ignored, lost]}
			memberOf={(members ?? []).map((m) => ({ id: idStr(m.id), name: m.name, required: m.required }))}
			onClose={props.onClose}
			onSubmit={async (v) => {
				const goes = v.how === 'lost'
				// Not before it is known what it would leave.
				if (goes && f.asset !== undefined && members === undefined) return false
				return (
					(await act(
						InventoryCountService.method.resolve,
						{ ref: ref(f.id), resolution: v.how, reason: v.reason, leave: goes ? leaving(members ?? [], v.kept) : [] },
						{ ok: '처리했습니다.' },
					)) !== undefined
				)
			}}
		/>
	)
}
