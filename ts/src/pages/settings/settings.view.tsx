/**
 * The settings: a tab for each thing that is set, and the one that is open.
 *
 * @module
 */

import { DetailPage, PageHeader, Stack, Tabs } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type SettingsViewProps = {
	/** Those the person signed in is shown. */
	tabs: { id: string; label: string }[]
	tab: string
	onTab: (id: string) => void
	/** The tab that is open. */
	children?: ReactNode
}

export default function SettingsView(props: SettingsViewProps): ReactNode {
	return (
		<DetailPage scrollbarLabel="설정 스크롤">
			<Stack gap="md" paddingTop="md">
				<PageHeader
					title="설정"
					tabs={<Tabs items={props.tabs} value={props.tab} onValueChange={props.onTab} prefix="settings" panelId="settings-panel" aria-label="설정" />}
				/>
				<Stack role="tabpanel" id="settings-panel" aria-labelledby={`settings-${props.tabs.findIndex((t) => t.id === props.tab)}`} gap="xl">
					{props.children}
				</Stack>
			</Stack>
		</DetailPage>
	)
}
