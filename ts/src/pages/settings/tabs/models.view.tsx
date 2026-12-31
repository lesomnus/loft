import { Button, List, ListItem, Section, SectionHeading } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type ModelsViewProps = {
	/** By maker and name, each with its code and the type it is of. */
	models: { id: string; name: string; code: string; type: string }[]
	/** Each not there for somebody who may not. */
	onAdd?: () => void
	onOpen?: (id: string) => void
}

export default function ModelsView(props: ModelsViewProps): ReactNode {
	const { onOpen } = props
	return (
		<Section>
			<SectionHeading
				title="모델"
				actions={
					props.onAdd !== undefined && (
						<Button variant="solid" onClick={props.onAdd}>
							+ 모델
						</Button>
					)
				}
			/>
			<List dividers aria-label="모델" empty="아직 아무것도 없습니다.">
				{props.models.map((m) => (
					<ListItem key={m.id} onClick={onOpen === undefined ? undefined : () => onOpen(m.id)} title={m.name} description={m.code || undefined} metadata={m.type} />
				))}
			</List>
		</Section>
	)
}
