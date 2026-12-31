import { Badge, Button, ButtonAnchor, List, ListItem, Section, SectionHeading, Stack, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded, Mark } from '../../../app/view.js'

export type LabelsViewProps = {
	tag: string
	print: string
	labels: Loaded<{ id: string; code: string; state: Mark; when: string; bound: boolean }[]>
	onUnbind: (id: string) => void
	onVoid: (id: string) => void
}

export default function LabelsView(props: LabelsViewProps): ReactNode {
	const { labels } = props
	return (
		<Section>
			<SectionHeading
				title="라벨"
				actions={
					<ButtonAnchor size="compact" href={props.print}>
						인쇄
					</ButtonAnchor>
				}
			/>
			<Stack gap="md">
				<Text variant="caption" as="p">
					라벨이 없어도 태그 <code>{props.tag}</code> 로 찾을 수 있습니다. QR 라벨을 붙이면 휴대폰으로 스캔해 바로 열립니다.
				</Text>
				<List dividers query={labels} empty="연결된 라벨이 없습니다.">
					{labels.data?.map((l) => (
						<ListItem
							key={l.id}
							title={<Text variant="mono">{l.code}…</Text>}
							description={l.when}
							trailing={<Badge tone={l.state.tone}>{l.state.word}</Badge>}
							actions={
								l.bound && (
									<>
										<Button onClick={() => props.onUnbind(l.id)}>떼기</Button>
										<Button danger onClick={() => props.onVoid(l.id)}>
											폐기
										</Button>
									</>
								)
							}
						/>
					))}
				</List>
			</Stack>
		</Section>
	)
}
