import { Badge, ButtonAnchor, List, ListItem, Section, SectionHeading } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded, Mark } from '../../../app/view.js'

export type WorkViewProps = { orders: Loaded<{ id: string; kind: string; name: string; when: string; state: Mark }[]> }

export default function WorkView({ orders }: WorkViewProps): ReactNode {
	return (
		<Section>
			<SectionHeading
				title="작업"
				actions={
					<ButtonAnchor size="compact" href="/work">
						작업 목록
					</ButtonAnchor>
				}
			/>
			<List dividers query={orders} empty="작업 기록이 없습니다.">
				{orders.data?.map((w) => (
					<ListItem key={w.id} title={w.name} description={`${w.kind} · ${w.when}`} trailing={<Badge tone={w.state.tone}>{w.state.word}</Badge>} />
				))}
			</List>
		</Section>
	)
}
