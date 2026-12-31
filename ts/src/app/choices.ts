/**
 * What a view is given to choose from: a space, a person, a type, a model as
 * the options of a `<select>` or a ValueMenu, and an asset found by typing as
 * a SearchChoice takes it. And assets read by identifier.
 *
 * @module
 */

import { useEffect, useMemo, useState } from 'react'

import type { Asset } from '../../gen/loft/asset_pb.js'
import { AssetService, idBytes, idStr, searchable, searchRule, searchTooShort } from '../api.js'
import { modelName, useCatalog } from '../catalog.js'
import { read, useEpoch, useLive, useRpc } from '../rpc.js'
import { kindWord, partyKindWord } from '../words.js'
import { useDebounced } from './hooks.js'
import { whenReleased } from './press.js'
import type { AssetSearch, Option } from './view.js'

const byLabel = (a: Option, b: Option): number => a.label.localeCompare(b.label, 'ko')

/** Spaces in tree order, each with the path to it. */
export function useSpaceOptions(): Option[] {
	const c = useCatalog()
	return useMemo(() => c.spaces.map((s) => ({ value: idStr(s.id), label: c.path(s.id) || s.name })).sort(byLabel), [c])
}

/** Asset types by name: all of them, or those of a kind. */
export function useTypeOptions(kind?: string): Option[] {
	const c = useCatalog()
	return useMemo(() => c.types.filter((t) => kind === undefined || t.kind === kind).map((t) => ({ value: idStr(t.id), label: t.name })).sort(byLabel), [c, kind])
}

/** Models by maker and name, each with its type, for a form that offers those of the type chosen. */
export function useModelOptions(): (Option & { type: string })[] {
	const c = useCatalog()
	return useMemo(() => c.models.map((m) => ({ value: idStr(m.id), label: modelName(m), type: idStr(m.type?.id) })).sort(byLabel), [c])
}

/**
 * People, teams and whoever else: a person with the team they are in, which a
 * choice of people is read by; and anybody told apart from whoever goes by
 * their name as a list tells them (D54), which says the team too.
 */
export function usePartyOptions(kinds: string[] = ['person']): Option[] {
	const c = useCatalog()
	return c.parties
		.filter((p) => kinds.includes(p.kind))
		.sort((a, b) => a.name.localeCompare(b.name, 'ko'))
		.map((p) => {
			const team = c.party(p.parentId)
			const called = c.called(p.id)
			const name = called !== p.name || team === undefined || p.kind !== 'person' ? called : `${p.name} · ${team.name}`
			return { value: idStr(p.id), label: kinds.length > 1 ? `${name} (${partyKindWord[p.kind]})` : name }
		})
}

/**
 * What Nox's SearchChoice is told to find an asset by typing. What was found is kept by its identifier, so that the one chosen is
 * still named once something else is typed.
 */
export function useAssetSearch(opts: { kind?: string; exclude?: Uint8Array[] } = {}): AssetSearch {
	const [q, setQ] = useState('')
	const d = useDebounced(q)
	const asked = searchable(d)
	const found = useRpc(AssetService.method.search, asked === '' ? null : { q: asked, kind: opts.kind ?? '', size: 12 })
	const ex = new Set((opts.exclude ?? []).map(idStr))
	const results = (asked === '' ? [] : (found.data?.items ?? [])).filter((a) => !ex.has(idStr(a.id))).map((a) => ({ value: idStr(a.id), label: `${a.tag} ${a.name}`, description: kindWord[a.kind] }))
	const [seen, setSeen] = useState<Option[]>([])
	const key = results.map((r) => r.value).join(',')
	useEffect(() => setSeen((was) => [...was.filter((o) => !results.some((r) => r.value === o.value)), ...results]), [key])
	return {
		options: seen,
		search: { results, hint: searchTooShort(d) ? searchRule : undefined, onQueryChange: setQ },
		loading: asked !== '' && found.state === 'pending',
	}
}

/**
 * Assets by identifier, read in groups of eight -- the most filters one list
 * takes, and they are or-ed. While another set is read, what was read of the
 * last is drawn.
 */
export function useAssets(ids: (Uint8Array | undefined)[]): Map<string, Asset> {
	return useAssetsOf(ids).last
}

/**
 * The assets {@link useAssets} reads, and undefined until those of these
 * identifiers are: for what is made once with all of them, as a form is
 * filled in with them.
 */
export function useAssetsRead(ids: (Uint8Array | undefined)[]): Map<string, Asset> | undefined {
	return useAssetsOf(ids).read
}

function useAssetsOf(ids: (Uint8Array | undefined)[]): { last: Map<string, Asset>; read: Map<string, Asset> | undefined } {
	const { epoch } = useEpoch()
	const live = useLive()
	const key = [...new Set(ids.map(idStr).filter((v) => v !== ''))].sort().join(',')
	const [m, setM] = useState({ key: undefined as string | undefined, m: new Map<string, Asset>() })
	useEffect(() => {
		let live = true
		const vs = key === '' ? [] : key.split(',')
		const chunks: string[][] = []
		for (let i = 0; i < vs.length; i += 8) chunks.push(vs.slice(i, i + 8))
		Promise.all(
			chunks.map((c) => read(AssetService.method.list, { filters: c.map((s) => ({ ref: { key: { case: 'id' as const, value: idBytes(s) } } })), size: 8 })),
		).then(
			(rs) => {
				if (!live) return
				const n = new Map<string, Asset>()
				for (const r of rs) for (const a of r.items) n.set(idStr(a.id), a)
				whenReleased(() => live && setM({ key, m: n }))
			},
			() => {},
		)
		return () => {
			live = false
		}
	}, [key, epoch, live])
	return { last: m.m, read: m.key === key ? m.m : undefined }
}
