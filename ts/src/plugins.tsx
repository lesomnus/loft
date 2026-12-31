/**
 * View plugins: modules built into the page that add to an asset's screen
 * where they apply (design 5). The page asks each one whether it matches an
 * asset, from the asset, its type and its model alone, and draws the ones
 * that do: a tab of its own, or a line under the asset's details.
 *
 * A plugin adds to the asset page; none replaces it. Two plugins for one
 * asset are two tabs or two lines, in the order they are listed here.
 *
 * @module
 */

import { useState, type ReactNode } from 'react'

import type { Asset } from '../gen/loft/asset_pb.js'
import type { AssetState } from '../gen/loft/asset_svc_pb.js'
import type { AssetType, ItemModel } from '../gen/loft/catalog_pb.js'
import { AssetService, fromInput, idBytes, idStr, ref, ts } from './api.js'
import { loaded, type Tone } from './app/view.js'
import type { RackUnit } from './components/rack.js'
import InstallView from './pages/assets/dialogs/install.view.js'
import RackView from './pages/assets/tabs/rack.view.js'
import { useAssetSearch } from './app/choices.js'
import { useAct, useRpc } from './rpc.js'

export interface PluginProps {
	a: Asset
	type: AssetType | undefined
	model: ItemModel | undefined
	manage: boolean
}

export interface Plugin {
	id: string
	matches: (p: PluginProps) => boolean
	/** A tab of its own. */
	tab?: { title: string; View: (p: PluginProps) => ReactNode }
	/** A line under the asset's details. */
	note?: (p: PluginProps) => { text: string; tone: Tone } | undefined
}

/** How many units a rack has: its model says, or its `units` attribute. */
function rackUnits(p: PluginProps): number {
	return p.model?.spec?.rackUnits || Number(p.a.attributes['units'] ?? 0) || 0
}

const rack: Plugin = {
	id: 'rack',
	matches: (p) => rackUnits(p) > 0 || (p.type?.spec?.capabilities ?? []).includes('rack'),
	tab: { title: '랙 배치도', View: Rack },
}

function Rack(p: PluginProps): ReactNode {
	const act = useAct()
	const size = rackUnits(p) || 42
	// The U range is the placement's, so the rack is read as it is now.
	const [now] = useState(() => ts(new Date()))
	const q = useRpc(AssetService.method.queryAt, { root: ref(p.a.id), dateAsOf: now, depth: 1 })
	const [install, setInstall] = useState<number>()
	const search = useAssetSearch({ kind: 'item', exclude: [p.a.id] })
	return (
		<>
			<RackView size={size} rack={loaded(q, (d) => laidOut(d.items, size))} onInstall={p.manage ? setInstall : undefined} />
			{install !== undefined && (
				<InstallView
					unit={install}
					search={search}
					onClose={() => setInstall(undefined)}
					onSubmit={async (v) =>
						(await act(
							AssetService.method.move,
							{ ref: ref(idBytes(v.asset)), to: ref(p.a.id), mode: 'installed', uFrom: Number(v.from), uTo: Number(v.to), reason: '랙 설치' },
							{ ok: '설치했습니다.' },
						)) !== undefined
					}
				/>
			)}
		</>
	)
}

/** What is in a rack of `size` units, unit by unit from the top. */
function laidOut(items: AssetState[], size: number): { units: RackUnit[]; used: string; loose: string[] } {
	const at = new Map<number, AssetState>()
	const loose: string[] = []
	for (const k of items) {
		if (k.depth !== 1 || !k.existed) continue
		if (k.mode === 'installed' && k.uFrom > 0) {
			for (let u = k.uFrom; u <= Math.max(k.uFrom, k.uTo); u++) at.set(u, k)
		} else {
			loose.push(k.tag)
		}
	}
	const units: RackUnit[] = []
	for (let u = size; u >= 1; u--) {
		const k = at.get(u)
		if (k === undefined) {
			units.push({ from: u, to: u })
			continue
		}
		if (u === Math.max(k.uFrom, k.uTo)) units.push({ from: k.uFrom, to: u, asset: { id: idStr(k.id), tag: k.tag, name: k.facts['name'] ?? '' } })
	}
	return { units, used: `${at.size}U 사용 · 장비 ${new Set([...at.values()].map((k) => idStr(k.id))).size}대`, loose }
}

const warranty: Plugin = {
	id: 'warranty',
	matches: (p) => (p.a.attributes['warranty_until'] ?? '') !== '',
	note: (p) => {
		const until = fromInput(`${p.a.attributes['warranty_until']}T23:59:59`)
		if (Number.isNaN(until.getTime())) return undefined
		const days = Math.ceil((until.getTime() - Date.now()) / 86400_000)
		return {
			text: days < 0 ? `보증이 ${-days}일 전에 끝났습니다.` : `보증 만료까지 ${days}일 (${p.a.attributes['warranty_until']})`,
			tone: days < 0 ? 'danger' : days < 90 ? 'warning' : 'success',
		}
	},
}

export const plugins: Plugin[] = [rack, warranty]
