/**
 * Who is signed in, and the small tables every page names things from: the
 * types, the models, the people and teams, the spaces.
 *
 * They are read once and again after any write, which for a tenant of a few
 * hundred of each is cheaper than asking for a name every time one is drawn.
 *
 * @module
 */

import type { DescMethod } from '@bufbuild/protobuf'
import { ActivityDots, Stack, Text } from '@lesomnus/nox'
import { createContext, useContext, useMemo, type ReactNode } from 'react'

import type { Asset } from '../gen/loft/asset_pb.js'
import type { Bookable } from '../gen/loft/booking_pb.js'
import type { AssetType, ItemModel } from '../gen/loft/catalog_pb.js'
import type { Party } from '../gen/loft/org_pb.js'
import type { PartyMeResponse } from '../gen/loft/org_svc_pb.js'
import { AssetService, AssetTypeService, BookableService, ItemModelService, PartyService, idStr, localize } from './api.js'
import { useRpc } from './rpc.js'

/** A method as gRPC names it: `/loft.AssetService/Add`. */
export function methodName(m: DescMethod): string {
	return `/${m.parent.typeName}/${m.name}`
}

export interface Catalog {
	me: PartyMeResponse
	/**
	 * Whether the signed-in person may call `method` -- an RPC, or a permission
	 * of `PermissionService`'s -- as roster says it (D89): what the server
	 * told the page of them (`PartyService.Me`'s `methods`). Which role they
	 * hold is roster's, and no name the page knows: a menu or a button is
	 * drawn for what it calls.
	 */
	may: (method: DescMethod) => boolean

	types: AssetType[]
	models: ItemModel[]
	parties: Party[]
	spaces: Asset[]
	bookables: Bookable[]

	type: (id: Uint8Array | undefined) => AssetType | undefined
	model: (id: Uint8Array | undefined) => ItemModel | undefined
	party: (id: Uint8Array | undefined) => Party | undefined
	/**
	 * A party as a list or a choice names it, told apart from whoever goes by
	 * its name (D54): empty for one there is none of.
	 */
	called: (id: Uint8Array | undefined) => string
	space: (id: Uint8Array | undefined) => Asset | undefined
	bookable: (asset: Uint8Array | undefined) => Bookable | undefined
	/** A space's place in the tree, as names from the top. */
	path: (id: Uint8Array | undefined) => string
}

const Ctx = createContext<Catalog | undefined>(undefined)

export function useCatalog(): Catalog {
	const v = useContext(Ctx)
	if (v === undefined) throw new Error('no catalog')
	return v
}

function byId<T extends { id: Uint8Array }>(vs: T[]): Map<string, T> {
	return new Map(vs.map((v) => [idStr(v.id), v]))
}

/**
 * What each party is called where a list or a choice names it, by the party,
 * as the server's lists call them (`namer.readApart`, D50, D54): by its name;
 * and, where another goes by the same name, with what tells them apart and is
 * never how either is reached -- the team it is in; then, where another of the
 * name is in a team of that name too, its 사번; and, where neither does, its
 * identifier.
 */
function calledApart(parties: Party[], by: Map<string, Party>): Map<string, string> {
	const named = new Map<string, Party[]>()
	for (const p of parties) named.set(p.name, [...(named.get(p.name) ?? []), p])
	const team = (p: Party): string => by.get(idStr(p.parentId))?.name ?? ''
	const out = new Map<string, string>()
	for (const same of named.values()) {
		for (const p of same) {
			const words = [p.name]
			if (same.length > 1) {
				if (team(p) !== '') words.push(team(p))
				const alike = same.filter((q) => team(q) === team(p))
				if (alike.length === 1) {
					// The team tells them apart.
				} else if (p.code !== '' && alike.filter((q) => q.code === p.code).length === 1) {
					words.push(p.code)
				} else {
					words.push(idStr(p.id))
				}
			}
			out.set(idStr(p.id), words.join(' · '))
		}
	}
	return out
}

export function CatalogProvider(props: { children: ReactNode }): ReactNode {
	const me = useRpc(PartyService.method.me, {})
	const types = useRpc(AssetTypeService.method.list, { size: 500 })
	const models = useRpc(ItemModelService.method.list, { size: 500 })
	const parties = useRpc(PartyService.method.list, { size: 500 })
	const spaces = useRpc(AssetService.method.search, { kind: 'space', size: 500 })
	const bookables = useRpc(BookableService.method.list, { size: 500 })

	const v = useMemo((): Catalog | undefined => {
		if (me.data === undefined) return undefined
		// Where the workspace is (#144), before anything in it is drawn: its
		// dates in its zone and its amounts in its currency, as the server
		// tells them.
		localize({ timezone: me.data.timezone, currency: me.data.currency })
		const t = byId(types.data?.items ?? [])
		const m = byId(models.data?.items ?? [])
		const p = byId(parties.data?.items ?? [])
		const called = calledApart(parties.data?.items ?? [], p)
		const s = byId(spaces.data?.items ?? [])
		const b = new Map((bookables.data?.items ?? []).map((v) => [idStr(v.asset?.id), v]))
		const methods = new Set(me.data.methods)
		const path = (id: Uint8Array | undefined): string => {
			const names: string[] = []
			let at = s.get(idStr(id))
			for (let i = 0; at !== undefined && i < 32; i++) {
				names.unshift(at.name)
				at = s.get(idStr(at.parentId))
			}
			return names.join(' › ')
		}
		return {
			me: me.data,
			may: (m) => methods.has(methodName(m)),
			types: types.data?.items ?? [],
			models: models.data?.items ?? [],
			parties: parties.data?.items ?? [],
			spaces: spaces.data?.items ?? [],
			bookables: bookables.data?.items ?? [],
			type: (id) => t.get(idStr(id)),
			model: (id) => m.get(idStr(id)),
			party: (id) => p.get(idStr(id)),
			called: (id) => called.get(idStr(id)) ?? '',
			space: (id) => s.get(idStr(id)),
			bookable: (id) => b.get(idStr(id)),
			path,
		}
	}, [me.data, types.data, models.data, parties.data, spaces.data, bookables.data])

	// Every list once before anything is drawn, so that a page reading a
	// default out of them on its first render does not read an empty one.
	const ready = [types, models, parties, spaces, bookables].every((q) => q.data !== undefined || q.state === 'error')
	if (v === undefined || !ready) {
		return (
			<Stack align="center" justify="center" height="100dvh" background="canvas" color="muted" role="status">
				{me.state === 'error' ? <Text>불러오지 못했습니다.</Text> : <ActivityDots aria-label="불러오는 중" />}
			</Stack>
		)
	}
	return <Ctx.Provider value={v}>{props.children}</Ctx.Provider>
}

/** A model as people say it: maker and name. */
export function modelName(m: ItemModel | undefined): string {
	if (m === undefined) return ''
	return [m.maker, m.name].filter((v) => v !== '').join(' ')
}
