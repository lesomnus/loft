/**
 * The frame, with who is signed in, what they may open and what waits for them.
 *
 * @module
 */

import type { DescMethod } from '@bufbuild/protobuf'
import { Alert, Box, useTheme } from '@lesomnus/nox'
import type { ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

import { AssetService, NotificationService, PurchaseService } from '../api.js'
import { BillingBanner } from '../pages/settings/billing-banner.js'
import { useCatalog } from '../catalog.js'
import { useOffline } from '../offline.js'
import { useRpc } from '../rpc.js'
import { useSession } from '../session.js'
import { useAppLinks } from './hooks.js'
import ShellView, { type Place } from './shell.view.js'

// `may` is what a page is for, which somebody roster says may not call it
// does not see in the menu (D89).
const places: (Place & { may?: DescMethod })[] = [
	{ href: '/', label: '대시보드', icon: 'dashboard' },
	{ href: '/assets', label: '자산', icon: 'asset' },
	{ href: '/spaces', label: '공간', icon: 'place' },
	{ href: '/reservations', label: '예약', icon: 'calendar' },
	{ href: '/custody', label: '지급·대여', icon: 'transfer' },
	{ href: '/stock', label: '재고', icon: 'stock' },
	{ href: '/counts', label: '실사', icon: 'count' },
	{ href: '/work', label: '작업', icon: 'work' },
	{ href: '/purchases', label: '구매', icon: 'purchase', may: PurchaseService.method.add },
	{ href: '/reports', label: '리포트', icon: 'report', may: AssetService.method.census },
	{ href: '/people', label: '사람', icon: 'people' },
	{ href: '/settings', label: '설정', icon: 'settings' },
]

export function Shell(props: { children: ReactNode }): ReactNode {
	const { session, signOut } = useSession()
	const c = useCatalog()
	const go = useNavigate()
	const at = useLocation().pathname
	const follow = useAppLinks()
	const theme = useTheme()
	const offline = useOffline()
	const inbox = useRpc(NotificationService.method.inbox, { unread: true, size: 1 }, { poll: 60_000 })

	return (
		<ShellView
			workspace={c.me.workspaceName || session.workspace.name}
			name={c.me.party?.name ?? c.me.holder?.name ?? c.me.holder?.alias ?? ''}
			places={places.filter((p) => p.may === undefined || c.may(p.may))}
			at={at}
			unread={inbox.data?.unread ?? 0}
			theme={theme.preference}
			onTheme={(v) => void theme.setPreference(v)}
			onSearch={(q) => go(`/assets?q=${encodeURIComponent(q)}`)}
			onSignOut={signOut}
			onClick={follow}
			notices={
				<>
					{offline && (
						<Box padding="sm">
							<Alert tone="warning" role="status" title="오프라인 — 마지막으로 본 내용">
								연결되면 다시 불러옵니다. 그동안 저장은 할 수 없고, 실사 스캔은 모아 두었다가 보냅니다.
							</Alert>
						</Box>
					)}
					<BillingBanner session={session} />
				</>
			}
		>
			{props.children}
		</ShellView>
	)
}
