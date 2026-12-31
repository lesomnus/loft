/**
 * Scans that could not be sent -- made offline, or refused on the way -- which
 * wait to be sent as whoever made them (`offline.ts`'s `wait`), once the
 * connection is back or they ask.
 *
 * @module
 */

import { useEffect, useState } from 'react'

import { InventoryCountService, idBytes, idStr, op, ref, ts } from '../../api.js'
import { useToast } from '../../app/toasts.js'
import { sent, wait, waiting } from '../../offline.js'
import { useAct } from '../../rpc.js'

const SCAN = 'count.scan'

/**
 * A scan as the queue keeps it, in the browser's storage: `seenAt` is when it
 * was seen, sent as the request's `dateSeen`. The key stays what it was before
 * every time was a `date_*` (D76), so that a scan queued by the page before is
 * sent by this one.
 */
type Queued = { count: string; code: string; at: string; seenAt: string; op: string }

const of = (count: string): Queued[] => waiting<Queued>(SCAN).filter((q) => q.count === count)

/** Scanning in a count: `scan` sends what was scanned or keeps it, and `flush` sends what was kept, `queued` of them. */
export function useScans(count: string): { scan: (code: string, at: string) => Promise<void>; flush: () => Promise<void>; queued: number } {
	const act = useAct()
	const toast = useToast()
	const [queued, setQueued] = useState(() => of(count).length)

	const send = async (q: Queued): Promise<boolean> => {
		const v = await act(
			InventoryCountService.method.scan,
			{
				ref: ref(idBytes(q.count)),
				code: q.code,
				at: q.at === '' ? undefined : ref(idBytes(q.at)),
				dateSeen: ts(new Date(q.seenAt)),
				op: idBytes(q.op),
			},
			{ quiet: true },
		)
		return v !== undefined
	}

	/** Kept to send later, saying so -- or saying it could not be kept. */
	const keep = (q: Queued, said: string, tone: 'info' | 'bad') => {
		if (wait(SCAN, q)) toast(said, tone)
		else toast('보내지 못했고, 이 브라우저에 저장해 둘 수도 없습니다. 다시 스캔하세요.', 'bad')
		setQueued(of(count).length)
	}

	const flush = async () => {
		const went: Queued[] = []
		for (const q of of(count)) if (await send(q)) went.push(q)
		sent(SCAN, went)
		setQueued(of(count).length)
	}

	useEffect(() => {
		const f = () => void flush()
		window.addEventListener('online', f)
		return () => window.removeEventListener('online', f)
	})

	const scan = async (code: string, at: string) => {
		const text = code.trim()
		if (text === '') return
		const q: Queued = { count, code: text, at, seenAt: new Date().toISOString(), op: idStr(op()) }
		if (!navigator.onLine) keep(q, '오프라인: 저장해 두었다가 연결되면 보냅니다.', 'info')
		else if (await send(q)) toast(`확인: ${text}`)
		else keep(q, '보내지 못해 저장해 두었습니다.', 'bad')
	}

	return { scan, flush, queued }
}
