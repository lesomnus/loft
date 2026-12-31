import { Badge, Button, CheckboxField, DateTimeField, Icon, type IconName, List, ListItem, Section, SectionHeading, Stack, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded } from '../../../app/view.js'

export type HistoryEntry = {
	id: string
	kind: 'placement' | 'fact' | 'stewardship' | 'link' | 'event'
	/** What happened, and why where it was said. */
	what: string
	/** From when, and until when where that is over. */
	when: string
	/** Who recorded it, and when. */
	recorded: string
	/** When it was put right, for one that was. */
	corrected?: string
	correctable: boolean
}

export type HistoryViewProps = {
	entries: Loaded<HistoryEntry[]>
	/** Whether what was put right is shown as well. */
	corrected: boolean
	onCorrected: (v: boolean) => void
	/** The moment it is read as it was known at, as a field writes it; empty for now. */
	known: string
	onKnown: (v: string) => void
	onCorrect: (id: string) => void
}

const glyphs: Record<HistoryEntry['kind'], IconName> = { placement: 'place', fact: 'edit', stewardship: 'person', link: 'link', event: 'dot' }

export default function HistoryView(props: HistoryViewProps): ReactNode {
	const { entries } = props
	return (
		<Section>
			<SectionHeading title="이력" />
			<Stack gap="md">
				<Text variant="caption" as="p">
					늦게 알게 된 일도 실제로 그랬던 시점으로 기록하고, 잘못된 기록은 지우지 않고 정정합니다.
				</Text>
				<Stack direction="row" wrap align="end" gap="md">
					<DateTimeField label="기록 시점" width={260} title="그때 시스템이 알던 대로 봅니다" value={props.known} onValueChange={props.onKnown} />
					<CheckboxField label="정정된 기록도" checked={props.corrected} onChange={(e) => props.onCorrected(e.target.checked)} />
				</Stack>
				<List dividers aria-label="이력" query={entries} empty="아직 아무것도 없습니다.">
					{entries.data?.map((e) => (
						<ListItem
							key={e.id}
							truncate={false}
							leading={
								<Text color="muted">
									<Icon name={glyphs[e.kind]} />
								</Text>
							}
							title={
								<Text color={e.corrected === undefined ? undefined : 'muted'} style={e.corrected === undefined ? undefined : { textDecoration: 'line-through' }}>
									{e.what}
								</Text>
							}
							description={`${e.when} · ${e.recorded}`}
							trailing={e.corrected !== undefined && <Badge>정정됨 {e.corrected}</Badge>}
							actions={e.correctable && <Button onClick={() => props.onCorrect(e.id)}>정정</Button>}
						/>
					))}
				</List>
			</Stack>
		</Section>
	)
}
