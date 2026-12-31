import type { ReactNode } from 'react'

import { NotificationService, ago, fmt, idStr } from '../../api.js'
import { loaded } from '../../app/view.js'
import { useAct, useRpc } from '../../rpc.js'
import NotificationsView from './notifications.view.js'

export function Notifications(): ReactNode {
	const act = useAct()
	const inbox = useRpc(NotificationService.method.inbox, { size: 200 }, { poll: 60_000 })
	return (
		<NotificationsView
			unread={inbox.data?.unread}
			notices={loaded(inbox, (d) =>
				d.items.map((n) => ({
					id: idStr(n.id),
					name: n.name,
					text: n.desc,
					when: ago(n.dateCreated),
					at: fmt(n.dateCreated),
					unread: n.dateRead === undefined,
					href: n.link || undefined,
				})),
			)}
			onRead={(id) => {
				const n = inbox.data?.items.find((x) => idStr(x.id) === id)
				if (n !== undefined) void act(NotificationService.method.markRead, { ids: [n.id] }, { quiet: true })
			}}
			onReadAll={async () => {
				await act(NotificationService.method.markRead, {}, { ok: '모두 읽음으로 표시했습니다.' })
			}}
		/>
	)
}
