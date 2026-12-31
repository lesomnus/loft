/**
 * The spaces: as they are, as they were at a moment, and what changed between
 * two.
 *
 * @module
 */

import { DetailPage, FormField, PageHeader, Stack, Tabs, ValueMenu } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Option } from '../../app/view.js'

export type SpacesViewProps = {
	tabs: { id: string; label: string }[]
	tab: string
	onTab: (id: string) => void
	/** The space the past is read under; not there where the tab reads none. */
	root?: { value: string; options: Option[]; onChange: (id: string) => void }
	/** The tab that is open. */
	children?: ReactNode
}

export default function SpacesView(props: SpacesViewProps): ReactNode {
	const { root } = props
	return (
		<DetailPage scrollbarLabel="공간 스크롤">
			<Stack gap="md" paddingTop="md">
				<PageHeader title="공간" description="공간의 지금 모습, 과거 어느 시점의 모습, 그리고 두 시점 사이에 바뀐 것을 봅니다." />
				<Tabs items={props.tabs} value={props.tab} onValueChange={props.onTab} prefix="spaces" panelId="spaces-panel" aria-label="언제의 공간" />
				<Stack role="tabpanel" id="spaces-panel" aria-labelledby={`spaces-${props.tabs.findIndex((t) => t.id === props.tab)}`} gap="md">
					{root !== undefined && (
						<FormField label="기준 공간" maxWidth={420}>
							<ValueMenu label="기준 공간" value={root.value} options={root.options} choose={root.onChange} searchable />
						</FormField>
					)}
					{props.children}
				</Stack>
			</Stack>
		</DetailPage>
	)
}
