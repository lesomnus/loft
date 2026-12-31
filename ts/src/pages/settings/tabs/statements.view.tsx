import { Button, List, ListItem, Section, SectionHeading } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded } from '../../../app/view.js'

export type StatementsViewProps = {
	/** Of each period that closed: its days, what it came to, and the day it closed. */
	statements: Loaded<{ id: string; period: string; total: string; closed: string }[]>
	onOpen: (id: string) => void
}

export default function StatementsView(props: StatementsViewProps): ReactNode {
	const { data, error } = props.statements
	return (
		<Section>
			<SectionHeading title="지난 명세서" />
			<List dividers aria-label="지난 명세서" query={{ data, error }} empty="닫힌 기간이 아직 없습니다.">
				{data?.map((s) => (
					<ListItem
						key={s.id}
						title={s.period}
						description={`닫은 날 ${s.closed}`}
						metadata={`합계 ${s.total}`}
						actions={
							<Button aria-haspopup="dialog" onClick={() => props.onOpen(s.id)}>
								보기
							</Button>
						}
					/>
				))}
			</List>
		</Section>
	)
}
