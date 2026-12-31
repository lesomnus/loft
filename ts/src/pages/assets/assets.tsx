import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

import { AssetService, download, errorText, fromInput, idBytes, idStr, raw, ref, searchable, searchRule, searchTooShort, ts } from '../../api.js'
import { useAddress, useDebounced } from '../../app/hooks.js'
import { useToast } from '../../app/toasts.js'
import { loaded, mark, optionsOf } from '../../app/view.js'
import { modelName, useCatalog } from '../../catalog.js'
import ReasonDialog from '../../components/reason-dialog.view.js'
import { useAssets, useModelOptions, useSpaceOptions, useTypeOptions } from '../../app/choices.js'
import { reasoned } from '../../reason.js'
import { useAct, useRpc } from '../../rpc.js'
import { conditionWord, kindWord, statusWord } from '../../words.js'
import AssetsView from './assets.view.js'
import NewAssetView from './dialogs/new-asset.view.js'

const PAGE = 50

export function Assets(): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const go = useNavigate()
	const toast = useToast()
	const spaces = useSpaceOptions()
	const types = useTypeOptions()
	const models = useModelOptions()

	const at = useAddress()
	const filters = { kind: at.get('kind'), status: at.get('status'), type: at.id('type'), within: at.id('within') }

	// What is typed is the box's own, and the address follows it; a search the
	// address has from elsewhere -- the box above every page -- is typed here.
	const asked = at.get('q')
	const [q, setQ] = useState(asked)
	const wrote = useRef(asked)
	useEffect(() => {
		if (asked === wrote.current) return
		wrote.current = asked
		setQ(asked)
	}, [asked])
	const dq = useDebounced(q)
	useEffect(() => {
		if (dq === wrote.current) return
		wrote.current = dq
		at.set({ q: dq })
	}, [dq])

	const found = useRpc(AssetService.method.search, {
		// Too short to be a search is the filters alone, and the page says why.
		q: searchable(dq),
		kind: filters.kind,
		status: filters.status,
		type: filters.type === '' ? undefined : ref(idBytes(filters.type)),
		within: filters.within === '' ? undefined : ref(idBytes(filters.within)),
		size: PAGE,
		offset: at.page * PAGE,
	})
	// What holds an asset is most often a space, which the catalog has; and
	// else another asset -- a rack, a kit -- which is read.
	const held = useAssets((found.data?.items ?? []).map((a) => (a.parentId.length === 0 || c.space(a.parentId) !== undefined ? undefined : a.parentId)))

	const [picked, setPicked] = useState<string[]>([])
	const [dialog, setDialog] = useState<'add' | 'export'>()
	const close = () => setDialog(undefined)

	return (
		<>
			<AssetsView
				assets={loaded(found, (d) => ({
					total: d.total,
					rows: d.items.map((a) => {
						const parent = idStr(a.parentId)
						const holder = held.get(parent)
						return {
							id: idStr(a.id),
							tag: a.tag,
							name: a.name,
							kind: a.kind === 'item' ? undefined : kindWord[a.kind],
							what: [c.type(a.type?.id)?.name ?? '', a.model === undefined ? '' : modelName(c.model(a.model.id))].filter((v) => v !== '').join(' · '),
							states: [mark(statusWord, a.status), ...(a.condition === 'good' ? [] : [mark(conditionWord, a.condition)])],
							where: parent === '' ? '' : c.path(a.parentId) || (holder === undefined ? '…' : `${holder.tag} ${holder.name}`),
							who: c.called(a.custodian?.id),
						}
					}),
				}))}
				busy={q !== dq || found.state === 'pending'}
				search={q}
				onSearch={setQ}
				searchRule={searchTooShort(dq) ? searchRule : undefined}
				filters={filters}
				onFilter={(k, v) => at.set({ [k]: v })}
				options={{
					kind: [{ value: '', label: '모든 종류' }, ...optionsOf(kindWord)],
					status: [{ value: '', label: '모든 상태' }, ...optionsOf(statusWord)],
					type: [{ value: '', label: '모든 유형' }, ...types],
					within: [{ value: '', label: '모든 위치' }, ...spaces],
				}}
				picked={picked}
				onPick={setPicked}
				page={at.page}
				pages={Math.max(1, Math.ceil((found.data?.total ?? 0) / PAGE))}
				onPage={at.goTo}
				onExport={c.may(AssetService.method.export) ? () => setDialog('export') : undefined}
				onAdd={c.may(AssetService.method.add) ? () => setDialog('add') : undefined}
				onSheet={c.may(AssetService.method.add) ? () => go('/assets/register') : undefined}
			/>
			{dialog === 'add' && (
				<NewAssetView
					kinds={optionsOf(kindWord)}
					types={types.map((o) => {
						const t = c.type(idBytes(o.value))
						return { ...o, kind: t?.kind ?? 'item', attributes: t?.spec?.attributes ?? [] }
					})}
					models={models}
					spaces={spaces}
					onClose={close}
					onSubmit={async (v) => {
						const made = await act(
							AssetService.method.add,
							{
								name: v.name,
								kind: v.kind,
								tag: v.tag,
								serial: v.serial,
								desc: v.desc,
								type: v.type === '' ? undefined : ref(idBytes(v.type)),
								model: v.model === '' ? undefined : ref(idBytes(v.model)),
								to: v.to === '' ? undefined : ref(idBytes(v.to)),
								dateAcquired: v.acquired === '' ? undefined : ts(fromInput(v.acquired)),
								dateOccurred: v.since === '' ? undefined : ts(fromInput(v.since)),
								attributes: Object.fromEntries(Object.entries(v.attributes).filter(([, x]) => x !== '')),
								reason: '등록',
							},
							{ ok: '등록했습니다.' },
						)
						if (made === undefined) return false
						go(`/assets/${idStr(made.id)}`)
						return true
					}}
				/>
			)}
			{/* A download of the people the register names, so it says what for. */}
			{dialog === 'export' && (
				<ReasonDialog
					title="자산 대장 내보내기"
					onClose={close}
					onReason={async (why) => {
						try {
							const v = await raw.asset.export({}, reasoned(why))
							download(v.data, v.name, v.contentType)
							return true
						} catch (err) {
							toast(errorText(err), 'bad')
							return false
						}
					}}
				/>
			)}
		</>
	)
}
