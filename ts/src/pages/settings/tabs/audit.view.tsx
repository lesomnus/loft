/**
 * Every write there was, and who made it: the trail, the newest first.
 *
 * @module
 */

import { Pagination, ResourceTable, SectionHeading, Stack, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { phoneRows, useNarrow } from '../../../app/hooks.js'
import type { Loaded } from '../../../app/view.js'

export type AuditViewProps = {
	writes: Loaded<{ id: string; when: string; who: string; action: string }[]>
	/** What is drawn is the page before, until this one is here. */
	busy?: boolean
	page: number
	/** Whether there is a page after this one. */
	more: boolean
	onPage: (page: number) => void
}

export default function AuditView(props: AuditViewProps): ReactNode {
	const narrow = useNarrow()
	const { writes } = props
	const rows = writes.data ?? []
	return (
		<Stack as="section" gap="sm" aria-busy={props.busy}>
			<SectionHeading title="감사 기록" />
			<Text variant="caption" as="p">
				모든 변경이 누가, 무엇을 바꿨는지 자동으로 남습니다
			</Text>
			<ResourceTable
				label="감사 기록"
				query={writes}
				empty="아직 아무것도 없습니다."
				collapseAt={760}
				fillHeight={false}
				style={narrow ? phoneRows : undefined}
				columns={[
					{ key: 'when', header: '언제', width: 170, narrow: 'secondary' },
					{ key: 'who', header: '누가', width: 150 },
					{ key: 'action', header: '동작', width: 200, grow: true, narrow: 'primary' },
				]}
			>
				{rows.map((a) => (
					<TableRow key={a.id}>
						<TableCell>{a.when}</TableCell>
						<TableCell>{a.who}</TableCell>
						<TableCell>
							<Text variant="mono">{a.action}</Text>
						</TableCell>
					</TableRow>
				))}
			</ResourceTable>
			<Pagination zeroBased page={props.page} hasNext={props.more} disabled={props.busy} onPageChange={props.onPage} />
		</Stack>
	)
}
