import { ButtonAnchor, List, ListItem, Section, SectionHeading } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded } from '../../../app/view.js'

export type InsideViewProps = {
	/** What is right inside it: how it is there, and who has it. */
	items: Loaded<{ id: string; tag: string; name: string; how: string }[]>
	/** Everything under it, whatever holds it: how many, and the list of them. */
	total?: number
	all: string
}

export default function InsideView(props: InsideViewProps): ReactNode {
	const { items } = props
	return (
		<Section>
			<SectionHeading
				title="바로 안에 있는 것"
				actions={
					<ButtonAnchor size="compact" href={props.all}>
						하위 전체 {props.total}개 보기
					</ButtonAnchor>
				}
			/>
			<List dividers query={items} empty="비어 있습니다.">
				{items.data?.map((x) => (
					<ListItem key={x.id} href={`/assets/${x.id}`} title={`${x.tag} ${x.name}`} metadata={x.how} />
				))}
			</List>
		</Section>
	)
}
