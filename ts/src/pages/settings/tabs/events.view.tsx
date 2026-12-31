/**
 * What was done in the workspace and why, the newest first.
 *
 * @module
 */

import { Pagination, ResourceTable, SectionHeading, Stack, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { phoneRows, useNarrow } from '../../../app/hooks.js'
import type { Loaded } from '../../../app/view.js'

export type EventsViewProps = {
	events: Loaded<{ id: string; when: string; kind: string; what: string; why: string }[]>
	/** What is drawn is the page before, until this one is here. */
	busy?: boolean
	page: number
	/** Whether there is a page after this one. */
	more: boolean
	onPage: (page: number) => void
}

export default function EventsView(props: EventsViewProps): ReactNode {
	const narrow = useNarrow()
	const { events } = props
	const rows = events.data ?? []
	return (
		<Stack as="section" gap="sm" aria-busy={props.busy}>
			<SectionHeading title="최근 작업 기록" />
			<Text variant="caption" as="p">
				무엇을 왜 했는지 — 자산 이력의 원천
			</Text>
			<ResourceTable
				label="최근 작업 기록"
				query={events}
				empty="아직 아무것도 없습니다."
				collapseAt={760}
				fillHeight={false}
				style={narrow ? phoneRows : undefined}
				columns={[
					{ key: 'when', header: '언제', width: 150, narrow: 'secondary' },
					{ key: 'kind', header: '무엇', width: 150 },
					{ key: 'what', header: '내용', width: 220, grow: true, narrow: 'primary' },
					{ key: 'why', header: '사유', width: 160, grow: true },
				]}
			>
				{rows.map((e) => (
					<TableRow key={e.id}>
						<TableCell>{e.when}</TableCell>
						<TableCell>
							<Text variant="mono">{e.kind}</Text>
						</TableCell>
						<TableCell>{e.what || (narrow ? e.kind : undefined)}</TableCell>
						<TableCell>
							<Text color="muted">{e.why}</Text>
						</TableCell>
					</TableRow>
				))}
			</ResourceTable>
			<Pagination zeroBased page={props.page} hasNext={props.more} disabled={props.busy} onPageChange={props.onPage} />
		</Stack>
	)
}
