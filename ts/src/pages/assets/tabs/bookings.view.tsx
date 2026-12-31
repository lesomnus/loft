import { Badge, ButtonAnchor, List, ListItem, Section, SectionHeading } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded, Mark } from '../../../app/view.js'

export type BookingsViewProps = {
	/** What books it in the next sixty days; `wrong` is what is the matter with it, if anything. */
	bookings: Loaded<{ id: string; name: string; when: string; who: string; state: Mark; wrong?: string }[]>
	/** The calendar, with this asset chosen. */
	calendar: string
	onOpen: (id: string) => void
}

export default function BookingsView(props: BookingsViewProps): ReactNode {
	const { bookings } = props
	return (
		<Section>
			<SectionHeading
				title="다가오는 예약 (60일)"
				actions={
					<ButtonAnchor size="compact" href={props.calendar}>
						예약 화면
					</ButtonAnchor>
				}
			/>
			<List dividers query={bookings} empty="예약이 없습니다.">
				{bookings.data?.map((b) => (
					<ListItem
						key={b.id}
						onClick={() => props.onOpen(b.id)}
						title={b.name}
						description={b.when}
						metadata={b.who}
						trailing={
							<>
								<Badge tone={b.state.tone}>{b.state.word}</Badge>
								{b.wrong !== undefined && <Badge tone="warning">{b.wrong}</Badge>}
							</>
						}
					/>
				))}
			</List>
		</Section>
	)
}
