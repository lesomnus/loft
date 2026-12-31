/**
 * The reports: a tab for each, and the one that is open.
 *
 * @module
 */

import { DetailPage, PageHeader, Stack, Tabs } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type ReportsViewProps = {
	tabs: { id: string; label: string }[]
	tab: string
	onTab: (id: string) => void
	/** The report that is open. */
	children?: ReactNode
}

export default function ReportsView(props: ReportsViewProps): ReactNode {
	return (
		<DetailPage scrollbarLabel="리포트 스크롤">
			<Stack gap="md" paddingTop="md">
				<PageHeader
					title="리포트"
					description="서버가 데이터베이스에서 더한 숫자입니다. 표마다 CSV로 내려받을 수 있습니다."
					tabs={<Tabs items={props.tabs} value={props.tab} onValueChange={props.onTab} prefix="reports" panelId="reports-panel" aria-label="리포트" />}
				/>
				<Stack role="tabpanel" id="reports-panel" aria-labelledby={`reports-${props.tabs.findIndex((t) => t.id === props.tab)}`} gap="xl">
					{props.children}
				</Stack>
			</Stack>
		</DetailPage>
	)
}
