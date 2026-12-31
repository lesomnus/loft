import { Badge, List, ListItem, Section, SectionHeading, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type BookablesViewProps = {
	/** Each with its rules in a line; `off` is one that takes no booking now. */
	bookables: { id: string; name: string; tag: string; rules: string; off: boolean }[]
	/** Not there for somebody who may not. */
	onOpen?: (id: string) => void
}

export default function BookablesView(props: BookablesViewProps): ReactNode {
	const { onOpen } = props
	return (
		<Section>
			<SectionHeading title="예약 자원" />
			<Text variant="caption" as="p">
				자산 화면의 '예약 가능하게'로 추가합니다. 같은 배타 그룹에 묶인 자원은 함께 예약되지 않습니다 (예: 대회의실과 그 안의 분할 회의실).
			</Text>
			<List dividers aria-label="예약 자원" empty="아직 아무것도 없습니다.">
				{props.bookables.map((b) => (
					<ListItem
						key={b.id}
						truncate={false}
						onClick={onOpen === undefined ? undefined : () => onOpen(b.id)}
						title={b.name}
						description={b.tag}
						metadata={b.rules}
						trailing={b.off && <Badge>중지</Badge>}
					/>
				))}
			</List>
		</Section>
	)
}
