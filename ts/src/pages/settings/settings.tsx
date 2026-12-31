import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'

import { EventService, PaymentService, TenantService } from '../../api.js'
import { useCatalog } from '../../catalog.js'
import { useSession } from '../../session.js'
import { Access } from './access.js'
import { PaymentTab } from './billing.js'
import { Bookables } from './bookables.js'
import { Models } from './models.js'
import { Audit, Events } from './records.js'
import SettingsView from './settings.view.js'
import LabelsView from './tabs/labels.view.js'
import { Types } from './types.js'
import { WorkspaceTab } from './workspace.js'

export function Settings(): ReactNode {
	const { session } = useSession()
	const c = useCatalog()
	const [sp, setSp] = useSearchParams()
	// Who pays for the workspace, what it used and its statements (design
	// 7.9): read by the people who run it, on a deployment that bills.
	const bills = session.billing === true && c.may(PaymentService.method.getPayer)
	const tabs = [
		{ id: 'types', label: '유형' },
		{ id: 'models', label: '모델' },
		{ id: 'bookables', label: '예약 자원' },
		{ id: 'labels', label: '라벨' },
		// The workspace's records -- what was done and why, every write, who
		// saw whose data -- are read by the people who run it and by its
		// auditors (`server/policy`, D79). What happened to one asset is on
		// its page, for everybody.
		...(c.may(EventService.method.recent)
			? [
					{ id: 'events', label: '작업 기록' },
					{ id: 'audit', label: '감사 기록' },
					{ id: 'access', label: '접속기록' },
				]
			: []),
		...(c.may(TenantService.method.configure) ? [{ id: 'workspace', label: '워크스페이스' }] : []),
		...(bills ? [{ id: 'billing', label: '결제' }] : []),
	]
	// A tab this person is not shown -- in a link kept from before, or made
	// by somebody else -- opens the first one, and not a refusal.
	const asked = sp.get('tab') ?? 'types'
	const tab = tabs.some((t) => t.id === asked) ? asked : 'types'
	return (
		<SettingsView tabs={tabs} tab={tab} onTab={(id) => setSp({ tab: id })}>
			{tab === 'types' && <Types />}
			{tab === 'models' && <Models />}
			{tab === 'bookables' && <Bookables />}
			{tab === 'labels' && <LabelsView print="/labels/print?count=24" />}
			{tab === 'events' && <Events />}
			{tab === 'audit' && <Audit />}
			{tab === 'access' && <Access />}
			{tab === 'workspace' && <WorkspaceTab />}
			{tab === 'billing' && <PaymentTab session={session} />}
		</SettingsView>
	)
}
