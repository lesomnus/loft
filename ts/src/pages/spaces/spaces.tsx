import type { Timestamp } from '@bufbuild/protobuf/wkt'
import { useMemo, useState, type ReactNode } from 'react'

import type { AssetState } from '../../../gen/loft/asset_svc_pb.js'
import { AssetService, fromInput, idBytes, idStr, localInput, ref, ts } from '../../api.js'
import { useSpaceOptions } from '../../app/choices.js'
import { useAddress } from '../../app/hooks.js'
import { loaded, mark, type Mark } from '../../app/view.js'
import { useCatalog, type Catalog } from '../../catalog.js'
import { useRpc } from '../../rpc.js'
import { conditionWord, kindWord, modeWord, statusWord } from '../../words.js'
import SpacesView from './spaces.view.js'
import DiffView from './tabs/diff.view.js'
import NowView, { type SpaceContents, type SpaceNode } from './tabs/now.view.js'
import ThenView, { type ThenRow } from './tabs/then.view.js'

const tabs = [
	{ id: 'now', label: '지금' },
	{ id: 'then', label: '시점 이동' },
	{ id: 'diff', label: '변화 비교' },
]

export function Spaces(): ReactNode {
	const c = useCatalog()
	const options = useSpaceOptions()
	const at = useAddress()
	const tab = tabs.find((t) => t.id === at.get('tab'))?.id ?? 'now'
	const pick = (id: string) => at.set({ space: id })
	const named = at.id('space')
	const picked = named === '' || c.space(idBytes(named)) === undefined ? '' : named
	// The past is read under the space picked, and under the first there is
	// until one is.
	const top = c.spaces.find((s) => c.space(s.parentId) === undefined)
	const root = picked !== '' ? picked : idStr(top?.id)

	return (
		<SpacesView
			tabs={tabs}
			tab={tab}
			onTab={(id) => at.set({ tab: id === 'now' ? '' : id })}
			root={tab === 'now' ? undefined : { value: root, options, onChange: pick }}
		>
			{tab === 'now' && <Now picked={picked} onPick={pick} />}
			{tab === 'then' && root !== '' && <Then root={root} />}
			{tab === 'diff' && root !== '' && <Diff root={root} />}
		</SpacesView>
	)
}

/** Every space, those in one by their names. */
function treeOf(c: Catalog): SpaceNode[] {
	return [...c.spaces]
		.sort((a, b) => a.name.localeCompare(b.name, 'ko'))
		.map((s) => ({
			id: idStr(s.id),
			parent: c.space(s.parentId) === undefined ? undefined : idStr(s.parentId),
			name: s.name,
			path: c.path(s.id),
			type: c.type(s.type?.id)?.name ?? '',
		}))
}

function Now(props: { picked: string; onPick: (id: string) => void }): ReactNode {
	const c = useCatalog()
	const spaces = useMemo(() => treeOf(c), [c])
	const id = props.picked === '' ? undefined : idBytes(props.picked)
	const kids = useRpc(AssetService.method.list, id === undefined ? null : { filters: [{ parentId: id }], size: 500 })
	const all = useRpc(AssetService.method.search, id === undefined ? null : { within: ref(id), size: 1 })
	const s = c.space(id)
	const type = c.type(s?.type?.id)

	// What was in the space picked before is not what is in this one.
	const contents: SpaceContents | undefined = s && {
		path: c.path(s.id),
		about: Object.entries(s.attributes)
			.map(([k, v]) => `${type?.spec?.attributes.find((d) => d.key === k)?.label ?? k} ${v}`)
			.join(' · '),
		total: all.state === 'pending' ? undefined : all.data?.total,
		items:
			kids.state === 'pending'
				? {}
				: loaded(kids, (d) =>
						d.items
							.slice()
							.sort((a, b) => (a.kind === b.kind ? a.tag.localeCompare(b.tag) : a.kind === 'space' ? -1 : 1))
							.map((a) => ({
								id: idStr(a.id),
								tag: a.tag,
								name: a.name,
								note: [a.kind === 'item' ? '' : (kindWord[a.kind] ?? a.kind), c.called(a.custodian?.id)].filter((v) => v !== '').join(' · '),
								state: mark(statusWord, a.status),
							})),
					),
	}
	return <NowView spaces={spaces} picked={props.picked} onPick={props.onPick} contents={contents} />
}

/** A moment a field says, and nothing while it says none. */
function moment(v: string): Timestamp | undefined {
	const d = fromInput(v)
	return Number.isNaN(d.getTime()) ? undefined : ts(d)
}

const noMoment = { error: '시점을 적어 주세요.' }

function Then(props: { root: string }): ReactNode {
	const [at, setAt] = useState(() => localInput(new Date(Date.now() - 365 * 86400_000)))
	const [known, setKnown] = useState('')
	const dateAsOf = moment(at)
	const q = useRpc(AssetService.method.queryAt, dateAsOf === undefined ? null : { root: ref(idBytes(props.root)), dateAsOf, dateKnown: moment(known), depth: 0 })
	return (
		<ThenView
			at={at}
			onAt={setAt}
			known={known}
			onKnown={setKnown}
			busy={q.state === 'pending'}
			rows={dateAsOf === undefined ? noMoment : loaded(q, (d) => stateRows(d.items))}
		/>
	)
}

/** What there was and what held it then, spaces before things. */
function stateRows(items: AssetState[]): ThenRow[] {
	return items
		.filter((s) => s.existed)
		.sort((a, b) => Number(b.kind === 'space') - Number(a.kind === 'space') || a.tag.localeCompare(b.tag))
		.map((s) => ({ id: idStr(s.id), parent: idStr(s.parentId), tag: s.tag, name: s.facts['name'] ?? '', space: s.kind === 'space', note: stateNote(s) }))
}

function stateNote(s: AssetState): string {
	const status = s.facts['status'] ?? 'active'
	const condition = s.facts['condition'] ?? 'good'
	return [
		s.mode === 'located' ? '' : (modeWord[s.mode] ?? s.mode),
		s.uFrom > 0 ? `U${s.uFrom}${s.uTo > s.uFrom ? `–${s.uTo}` : ''}` : '',
		s.slot,
		s.stewardNames['custodian'] ?? '',
		status === 'active' ? '' : (statusWord[status] ?? status),
		condition === 'good' ? '' : (conditionWord[condition] ?? condition),
	]
		.filter((v) => v !== '')
		.join(' · ')
}

const fieldNames: Record<string, string> = {
	parent: '위치',
	name: '이름',
	desc: '설명',
	status: '상태',
	condition: '컨디션',
	serial: '시리얼',
	tag: '태그',
	type: '유형',
	model: '모델',
	'steward.custodian': '사용자',
	'steward.owner': '소유',
	'steward.manager': '관리 담당',
}

/** A value as a person reads it: a status word rather than the code. */
function valueOf(field: string, v: string): string {
	if (field === 'status') return statusWord[v] ?? v
	if (field === 'condition') return conditionWord[v] ?? v
	return v
}

const whats: Record<string, Mark> = {
	entered: { word: '들어옴', tone: 'success' },
	left: { word: '나감', tone: 'danger' },
	moved: { word: '자리 바뀜', tone: 'warning' },
	changed: { word: '바뀜', tone: 'warning' },
}

function Diff(props: { root: string }): ReactNode {
	const [from, setFrom] = useState(() => localInput(new Date(Date.now() - 90 * 86400_000)))
	const [to, setTo] = useState(() => localInput(new Date()))
	const dateFrom = moment(from)
	const dateTo = moment(to)
	const known = dateFrom !== undefined && dateTo !== undefined
	const q = useRpc(AssetService.method.diff, known ? { root: ref(idBytes(props.root)), dateFrom, dateTo } : null)
	return (
		<DiffView
			from={from}
			onFrom={setFrom}
			to={to}
			onTo={setTo}
			busy={q.state === 'pending'}
			changes={
				known
					? loaded(q, (d) =>
							d.changes.map((x, i) => ({
								key: String(i),
								id: idStr(x.id),
								tag: x.tag,
								name: x.name,
								what: whats[x.what] ?? { word: x.what, tone: 'neutral' },
								field: fieldNames[x.field] ?? x.field.replace(/^attr\./, '속성 '),
								before: valueOf(x.field, x.before),
								after: valueOf(x.field, x.after),
							})),
						)
					: noMoment
			}
		/>
	)
}
