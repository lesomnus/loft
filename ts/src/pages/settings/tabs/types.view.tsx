import { Badge, Button, List, ListItem, Section, SectionHeading, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type TypeRow = {
	id: string
	name: string
	/** 물품, 공간, 키트 or 그룹. */
	kind: string
	/** What an asset of it has, by name. */
	attributes: string
	/** Which writing of its attributes this is. */
	version: string
}

export type TypesViewProps = {
	types: TypeRow[]
	/** Each not there for somebody who may not. */
	onAdd?: () => void
	onOpen?: (id: string) => void
}

export default function TypesView(props: TypesViewProps): ReactNode {
	const { onOpen } = props
	return (
		<Section>
			<SectionHeading
				title="자산 유형"
				actions={
					props.onAdd !== undefined && (
						<Button variant="solid" onClick={props.onAdd}>
							+ 유형
						</Button>
					)
				}
			/>
			<Text variant="caption" as="p">
				유형은 자산이 가지는 속성(예: 노트북의 CPU, 메모리)을 정합니다. 속성의 키는 바꾸지 않는 것이 좋습니다 — 이력이 키로 남습니다.
			</Text>
			<List dividers aria-label="자산 유형" empty="아직 아무것도 없습니다.">
				{props.types.map((t) => (
					<ListItem
						key={t.id}
						onClick={onOpen === undefined ? undefined : () => onOpen(t.id)}
						truncate={false}
						title={t.name}
						description={t.attributes || undefined}
						metadata={t.version}
						trailing={<Badge>{t.kind}</Badge>}
					/>
				))}
			</List>
		</Section>
	)
}
