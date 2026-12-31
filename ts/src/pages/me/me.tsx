import { useState, type ReactNode } from 'react'

import { AssetService, CustodyService, NotificationService, fmt, idStr, leavePage, ref } from '../../api.js'
import { loaded, mark } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useAct, useRpc } from '../../rpc.js'
import { custodyKindWord, statusWord } from '../../words.js'
import MeView from './me.view.js'

export function Me(): ReactNode {
	const c = useCatalog()
	const act = useAct()
	// Whether what this person is told here goes by mail as well: theirs.
	const [mailOff, setMailOff] = useState(c.me.holder?.mailOff ?? false)
	const [mailBusy, setMailBusy] = useState(false)
	const setMail = async (off: boolean): Promise<void> => {
		setMailBusy(true)
		const v = await act(NotificationService.method.setMail, { off }, { ok: off ? '메일 알림을 껐습니다. 앱에서는 계속 받습니다.' : '메일 알림을 켰습니다.' })
		if (v !== undefined) setMailOff(v.off)
		setMailBusy(false)
	}
	const p = c.me.party
	const mine = useRpc(AssetService.method.search, p === undefined ? null : { custodian: ref(p.id), size: 200 })
	const custodies = useRpc(CustodyService.method.list, p === undefined ? null : { filters: [{ party: ref(p.id) }], size: 200 })
	const manage = c.me.accountUrl

	return (
		<MeView
			name={p?.name ?? c.me.holder?.name ?? '-'}
			login={c.me.holder?.alias ?? '-'}
			email={p?.email || '-'}
			team={c.called(p?.parentId) || '-'}
			workspace={c.me.workspaceName || '-'}
			manage={manage === '' ? undefined : manage}
			leave={manage === '' ? undefined : leavePage(manage)}
			mail={!mailOff}
			mailBusy={mailBusy}
			onMail={(on) => void setMail(!on)}
			// Somebody the register has no record of holds nothing.
			waiting={
				p === undefined
					? { data: [] }
					: loaded(custodies, (d) =>
							d.items
								.filter((x) => x.status === 'open' && x.dateAcknowledged === undefined)
								.map((x) => ({ id: idStr(x.id), what: `${custodyKindWord[x.kind]} · ${fmt(x.dateIssued, 'date')}`, memo: x.desc })),
						)
			}
			onAcknowledge={async (id) => {
				const x = custodies.data?.items.find((v) => idStr(v.id) === id)
				if (x !== undefined) await act(CustodyService.method.acknowledge, { ref: ref(x.id) }, { ok: '확인했습니다.' })
			}}
			assets={p === undefined ? { data: [] } : loaded(mine, (d) => d.items.map((a) => ({ id: idStr(a.id), tag: a.tag, name: a.name, state: mark(statusWord, a.status) })))}
			loans={
				p === undefined
					? { data: [] }
					: loaded(custodies, (d) =>
							d.items.filter((x) => x.status === 'open' && x.kind === 'loan').map((x) => ({ id: idStr(x.id), name: x.desc || '대여', due: fmt(x.dateDue) })),
						)
			}
		/>
	)
}
