/**
 * The access record of a month: who read, wrote or took out whose data, from
 * where, and what a download was for.
 *
 * @module
 */

import { Button, FilterBar, FormField, Pagination, ResourceTable, SectionHeading, Stack, TableCell, TableRow, Text, ValueMenu } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { phoneRows, useNarrow } from '../../../app/hooks.js'
import type { Loaded, Option } from '../../../app/view.js'

export type AccessRow = {
	id: string
	when: string
	who: string
	/** 조회, 수정 or 내려받기, and the call it was. */
	kind: string
	action: string
	whose: string
	from: string
	result: string
	/** What a download was for. */
	why: string
}

export type AccessFilters = { actor: string; subject: string; kind: string }

export type AccessViewProps = {
	/** 2027년 3월. */
	month: string
	/** By how many months on, or back. */
	onMonth: (by: number) => void
	onReload: () => void
	filters: AccessFilters
	onFilter: (key: keyof AccessFilters, value: string) => void
	/** What each filter offers. */
	options: Record<keyof AccessFilters, Option[]>
	record: Loaded<{ rows: AccessRow[]; calls: number; downloads: number; refused: number }>
	/** What is drawn is what was asked for before, until this is here. */
	busy?: boolean
	page: number
	/** Whether there is a page after this one. */
	more: boolean
	onPage: (page: number) => void
}

export default function AccessView(props: AccessViewProps): ReactNode {
	const narrow = useNarrow()
	const { filters, options, record, onFilter } = props
	const rows = record.data?.rows ?? []
	return (
		<Stack as="section" gap="sm" aria-busy={props.busy}>
			<SectionHeading title={`접속기록 — ${props.month}`} actions={<Button onClick={props.onReload}>새로고침</Button>} />
			<Text variant="caption" as="p">
				개인정보를 읽거나 쓰거나 내려받은 호출마다 한 줄씩 남습니다. 매달 점검하고, 내려받기는 그 사유를 확인하세요.
			</Text>
			{/* On a phone the filters are one button, which stands beside these. */}
			<Stack direction={narrow ? 'row' : 'column'} gap="sm" align={narrow ? 'center' : 'stretch'}>
				<Stack direction="row" gap="sm">
					<Button variant="outline" onClick={() => props.onMonth(-1)}>‹ 이전 달</Button>
					<Button variant="outline" onClick={() => props.onMonth(1)}>다음 달 ›</Button>
				</Stack>
				<FilterBar role="search" aria-label="접속기록 거르기" label="필터" active={Object.values(filters).filter((v) => v !== '').length}>
					<FormField label="누가">
						<ValueMenu label="누가" value={filters.actor} options={options.actor} choose={(v) => onFilter('actor', v)} searchable />
					</FormField>
					<FormField label="누구의 정보">
						<ValueMenu label="누구의 정보" value={filters.subject} options={options.subject} choose={(v) => onFilter('subject', v)} searchable />
					</FormField>
					<FormField label="종류">
						<ValueMenu label="종류" value={filters.kind} options={options.kind} choose={(v) => onFilter('kind', v)} alignItemWithTrigger />
					</FormField>
				</FilterBar>
			</Stack>
			{record.data !== undefined && (
				<Text as="p">
					이 달 {record.data.calls}건 · 내려받기 {record.data.downloads}건 · 거부 {record.data.refused}건
				</Text>
			)}
			<ResourceTable
				label="접속기록"
				query={record}
				empty="이 조건에 맞는 기록이 없습니다."
				collapseAt={760}
				fillHeight={false}
				style={narrow ? phoneRows : undefined}
				columns={[
					{ key: 'when', header: '언제', width: 140, narrow: 'secondary' },
					{ key: 'who', header: '누가', width: 80, narrow: 'primary' },
					{ key: 'what', header: '무엇을', width: 200, grow: true, narrow: 'primary' },
					{ key: 'whose', header: '누구의 정보', width: 110 },
					{ key: 'from', header: '어디서', width: 100 },
					{ key: 'result', header: '결과', width: 80 },
					{ key: 'why', header: '내려받은 이유', width: 110 },
				]}
			>
				{rows.map((e) => (
					<TableRow key={e.id}>
						<TableCell>{e.when}</TableCell>
						<TableCell>{e.who}</TableCell>
						<TableCell>
							{e.kind} <Text variant="mono">{e.action}</Text>
						</TableCell>
						<TableCell>{e.whose}</TableCell>
						<TableCell>{e.from}</TableCell>
						<TableCell>{e.result}</TableCell>
						<TableCell>{e.why}</TableCell>
					</TableRow>
				))}
			</ResourceTable>
			<Pagination zeroBased page={props.page} hasNext={props.more} disabled={props.busy} onPageChange={props.onPage} />
		</Stack>
	)
}
