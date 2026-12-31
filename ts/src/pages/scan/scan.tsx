import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'

import type { Label } from '../../../gen/loft/asset_pb.js'
import { LabelService, errorText, idBytes, idStr, ref } from '../../api.js'
import { useAssetSearch } from '../../app/choices.js'
import { useCatalog } from '../../catalog.js'
import { read, useAct } from '../../rpc.js'
import { Camera } from './camera.js'
import LabelView from './label.view.js'
import ScanView from './scan.view.js'

export function Scan(): ReactNode {
	const { code } = useParams()
	const go = useNavigate()
	const [busy, setBusy] = useState(false)
	const [err, setErr] = useState('')
	const [blank, setBlank] = useState<Label>()

	const resolve = async (v: string) => {
		const t = v.trim()
		if (t === '') return
		setBusy(true)
		setErr('')
		try {
			const r = await read(LabelService.method.resolve, { code: t })
			if (r.asset !== undefined) {
				go(`/assets/${idStr(r.asset.id)}`, { replace: code !== undefined })
				return
			}
			if (r.label !== undefined) {
				setBlank(r.label)
				return
			}
			setErr('아무것도 찾지 못했습니다.')
		} catch (e) {
			setErr(errorText(e))
		} finally {
			setBusy(false)
		}
	}

	useEffect(() => {
		if (code !== undefined) void resolve(code)
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [code])

	if (blank !== undefined) return <Blank label={blank} onDone={() => setBlank(undefined)} />
	return (
		<ScanView busy={busy} error={err === '' ? undefined : err} onFind={(v) => void resolve(v)}>
			<Camera onCode={(v) => void resolve(v)} />
		</ScanView>
	)
}

/** A label printed ahead of time, not on anything yet: put it on something. */
function Blank(props: { label: Label; onDone: () => void }): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const go = useNavigate()
	const search = useAssetSearch()
	return (
		<LabelView
			gone={props.label.state === 'void'}
			search={search}
			onAgain={props.onDone}
			onBind={
				c.may(LabelService.method.bind)
					? async (asset) => {
							const v = await act(LabelService.method.bind, { ref: ref(props.label.id), asset: ref(idBytes(asset)) }, { ok: '라벨을 연결했습니다.' })
							if (v !== undefined) go(`/assets/${asset}`)
						}
					: undefined
			}
		/>
	)
}
