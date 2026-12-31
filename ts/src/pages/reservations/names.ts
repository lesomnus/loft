import { useMemo } from 'react'

import { idStr } from '../../api.js'
import { useAssets } from '../../app/choices.js'
import { useCatalog } from '../../catalog.js'
import { kindWord } from '../../words.js'

/** What the reservable assets are called, by identifier: each with its kind, but for a space. */
export function useResourceNames(): Map<string, string> {
	const c = useCatalog()
	const assets = useAssets(c.bookables.map((b) => b.asset?.id))
	return useMemo(() => new Map([...assets.values()].map((a) => [idStr(a.id), `${a.name}${a.kind !== 'space' ? ` (${kindWord[a.kind]})` : ''}`])), [assets])
}

/** What a reservation booked, in a line. */
export function called(names: Map<string, string>, ids: Uint8Array[]): string {
	return ids.map((x) => names.get(idStr(x)) ?? '').join(', ')
}
