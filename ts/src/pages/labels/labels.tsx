import QRCode from 'qrcode'
import { useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'

import type { Label } from '../../../gen/loft/asset_pb.js'
import { LabelService, errorText, idBytes, idStr, knownId, labelCodeText } from '../../api.js'
import { useAssets } from '../../app/choices.js'
import { useAppLinks } from '../../app/hooks.js'
import type { Loaded } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { call } from '../../rpc.js'
import type { LabelSize } from './label-sheet.js'
import LabelsView from './labels.view.js'

/**
 * One print per opening of the page. A dev build mounts everything twice, and
 * a second print would be a second set of labels nobody asked for.
 */
const printing = new Map<string, ReturnType<typeof print>>()

function print(ids: string[], blank: number) {
	return call(LabelService.method.print, ids.length > 0 ? { assetIds: ids.map(idBytes) } : { count: Math.min(Math.max(blank, 1), 200) })
}

/** The host a label's address is on, for the sheet's heading. */
function hostOf(u: string | undefined): string {
	try {
		return u === undefined ? '' : new URL(u).host
	} catch {
		return ''
	}
}

function sizeOf(v: string | null): LabelSize {
	return v === 's' || v === 'l' ? v : 'm'
}

/**
 * A sheet of QR labels to print: one for each asset named, bound already, or
 * a number of blank ones to stick on things later.
 *
 * It asks for the labels when it is opened, so opening it is printing them:
 * reloading the page makes new ones. That is deliberate -- a label is a row,
 * and one that was never stuck on anything is simply never bound.
 */
export function LabelsPage(): ReactNode {
	const [sp] = useSearchParams()
	const c = useCatalog()
	const follow = useAppLinks()
	const ids = (sp.get('assets') ?? '')
		.split(',')
		.map(knownId)
		.filter((v) => v !== '')
	const blank = Number(sp.get('count') ?? '0')
	const [got, setGot] = useState<Loaded<{ label: Label; qr: string }[]> & { host: string }>({ host: '' })
	const [size, setSize] = useState(() => sizeOf(sp.get('size')))
	const assets = useAssets(ids.map((s) => idBytes(s)))

	useEffect(() => {
		let live = true
		void (async () => {
			try {
				const k = sp.toString()
				let p = printing.get(k)
				if (p === undefined) {
					p = print(ids, blank)
					printing.set(k, p)
					setTimeout(() => printing.delete(k), 5000)
				}
				const v = await p
				const qr = await Promise.all(v.urls.map((u) => QRCode.toDataURL(u, { margin: 0, errorCorrectionLevel: 'M', width: 256 })))
				if (live) setGot({ data: v.labels.map((label, i) => ({ label, qr: qr[i] ?? '' })), host: hostOf(v.urls[0]) })
			} catch (e) {
				if (live) setGot({ error: errorText(e), host: '' })
			}
		})()
		return () => {
			live = false
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [])

	return (
		<LabelsView
			labels={{
				error: got.error,
				data: got.data?.map(({ label, qr }) => {
					const a = assets.get(idStr(label.subjectId))
					return {
						id: idStr(label.id),
						qr,
						tag: a?.tag ?? '',
						name: a?.name ?? (label.subjectId.length > 0 ? '…' : '미부착 라벨'),
						code: `${labelCodeText(label.code)} ${c.me.workspaceName}`,
					}
				}),
			}}
			host={got.host}
			size={size}
			onSize={setSize}
			onPrint={() => window.print()}
			onClick={follow}
		/>
	)
}
