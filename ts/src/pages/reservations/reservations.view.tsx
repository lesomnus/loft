/**
 * The reservations: the week, one's own, and for whoever decides on them the
 * requests and all there are.
 *
 * @module
 */

import { Button, DetailPage, PageHeader, Stack, Tabs } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type ReservationsViewProps = {
	tabs: { id: string; label: string }[]
	tab: string
	onTab: (id: string) => void
	onAdd: () => void
	children?: ReactNode
}

export default function ReservationsView(props: ReservationsViewProps): ReactNode {
	return (
		<DetailPage scrollbarLabel="예약 스크롤">
			<Stack gap="md" paddingTop="md">
				<PageHeader
					title="예약"
					description="회의실, 장비, 키트를 시간 단위로 예약합니다. 겹치는 예약은 받지 않습니다."
					actions={
						<Button variant="solid" onClick={props.onAdd}>
							+ 예약
						</Button>
					}
				/>
				<Tabs items={props.tabs} value={props.tab} onValueChange={props.onTab} prefix="reservations" panelId="reservations-panel" aria-label="예약 보기" />
				<Stack role="tabpanel" id="reservations-panel" aria-labelledby={`reservations-${props.tabs.findIndex((t) => t.id === props.tab)}`}>
					{props.children}
				</Stack>
			</Stack>
		</DetailPage>
	)
}
