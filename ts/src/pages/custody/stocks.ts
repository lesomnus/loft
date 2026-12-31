import { useEffect, useState } from 'react'

import { StockService, idBytes, idStr, ref } from '../../api.js'
import { whenReleased } from '../../app/press.js'
import { read, useEpoch } from '../../rpc.js'

/** What each stock is called, by its identifier: one that cannot be read is not there. */
export function useStockNames(ids: (Uint8Array | undefined)[]): Map<string, string> {
	const { epoch } = useEpoch()
	const key = [...new Set(ids.map(idStr).filter((v) => v !== ''))].sort().join(',')
	const [names, setNames] = useState(new Map<string, string>())
	useEffect(() => {
		if (key === '') return
		let live = true
		void Promise.allSettled(key.split(',').map((id) => read(StockService.method.get, { ref: ref(idBytes(id)) }))).then((rs) => {
			const n = new Map(rs.flatMap((r) => (r.status === 'fulfilled' ? [[idStr(r.value.id), r.value.name] as const] : [])))
			whenReleased(() => live && setNames(n))
		})
		return () => {
			live = false
		}
	}, [key, epoch])
	return names
}
