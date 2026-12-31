/**
 * What was handed to whom: a table whose rows are a list on a phone.
 *
 * @module
 */

import {
	Badge,
	Button,
	CheckboxField,
	DetailPage,
	EmptyState,
	FormField,
	ListPage,
	PageHeader,
	Pagination,
	ResourceLink,
	ResourceTable,
	Stack,
	TableCell,
	TableRow,
	Text,
	ValueMenu,
} from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { phoneRows, useNarrow } from '../../app/hooks.js'
import type { Loaded, Mark } from '../../app/view.js'

export type CustodyRow = {
	id: string
	/** Who it was handed to. */
	who: string
	/** 지급 or 대여. */
	kind: string
	issued: string
	/** When it is due back: nothing for one handed over for keeps. */
	due?: string
	late: boolean
	/** When whoever got it said it arrived: nothing until then. */
	acknowledged?: string
	state: Mark
	desc: string
}

export type CustodiesViewProps = {
	custodies: Loaded<CustodyRow[]>
	/** What is drawn is of the filter before, until this one's is here. */
	busy?: boolean
	/** `open`, `returned` or `all`. */
	status: string
	onStatus: (v: string) => void
	/** Only what is past when it was due back. */
	overdue: boolean
	onOverdue: (v: boolean) => void
	page: number
	pages: number
	onPage: (page: number) => void
	/** Not there for somebody who hands nothing over. */
	onAdd?: () => void
}

const statuses = [
	{ value: 'open', label: '진행 중' },
	{ value: 'returned', label: '반납 완료' },
	{ value: 'all', label: '전체' },
]

export default function CustodiesView(props: CustodiesViewProps): ReactNode {
	const narrow = useNarrow()
	const { custodies } = props
	const rows = custodies.data ?? []

	const head = (
		<Stack gap="md">
			<PageHeader
				title="지급·대여"
				description="자산을 사람에게 건네고 돌려받는 기록입니다. 지급은 기한 없이, 대여는 반납 기한이 있습니다."
				actions={
					props.onAdd !== undefined && (
						<Button variant="solid" onClick={props.onAdd}>
							+ 지급·대여
						</Button>
					)
				}
			/>
			<Stack role="search" aria-label="지급·대여 거르기" direction="row" align="end" gap="md" wrap>
				<FormField label="상태" width={160}>
					<ValueMenu label="상태" value={props.status} options={statuses} choose={props.onStatus} alignItemWithTrigger />
				</FormField>
				<Stack paddingY="sm">
					<CheckboxField label="반납 기한 지난 것만" checked={props.overdue} onChange={(e) => props.onOverdue(e.target.checked)} />
				</Stack>
			</Stack>
		</Stack>
	)
	const empty = <EmptyState size="compact" titleAs="p" title="없습니다." role="status" />
	const pager = <Pagination zeroBased page={props.page} pages={props.pages} onPageChange={props.onPage} />

	const table = (
		<ResourceTable
			label="지급·대여"
			query={custodies}
			empty={empty}
			collapseAt={760}
			fillHeight={!narrow}
			style={narrow ? phoneRows : undefined}
			columns={[
				{ key: 'who', header: '받은 사람', width: 160, grow: true, narrow: 'primary' },
				{ key: 'kind', header: '구분', width: 70 },
				{ key: 'issued', header: '건넨 날', width: 110 },
				{ key: 'due', header: '반납 기한', width: 170 },
				{ key: 'acknowledged', header: '인수 확인', width: 110 },
				{ key: 'state', header: '상태', width: narrow ? 72 : 100, narrow: 'primary' },
				{ key: 'desc', header: '메모', width: 160, grow: true },
			]}
		>
			{rows.map((x) => (
				<TableRow key={x.id}>
					<TableCell>
						<ResourceLink plain href={`/custody/${x.id}`}>{x.who}</ResourceLink>
					</TableCell>
					<TableCell>{x.kind}</TableCell>
					<TableCell>{narrow ? `건넨 날 ${x.issued}` : x.issued}</TableCell>
					{/* On a phone a line of its own, under when it was handed over. */}
					<TableCell style={narrow && x.due !== undefined ? { flexBasis: 200 } : undefined}>
						{(!narrow || x.due !== undefined) && <Text color={x.late ? 'danger' : undefined}>{narrow ? `반납 기한 ${x.due}` : (x.due ?? '-')}</Text>}
					</TableCell>
					<TableCell>{x.acknowledged === undefined ? <Text color="warning">{narrow ? '인수 확인 대기' : '대기'}</Text> : narrow ? undefined : x.acknowledged}</TableCell>
					<TableCell>
						<Badge tone={x.state.tone}>{x.state.word}</Badge>
					</TableCell>
					<TableCell>
						{x.desc !== '' && (
							<Text color="muted" lines={2}>
								{x.desc}
							</Text>
						)}
					</TableCell>
				</TableRow>
			))}
		</ResourceTable>
	)

	if (narrow) {
		return (
			<DetailPage scrollbarLabel="지급·대여 스크롤" aria-busy={props.busy}>
				<Stack gap="md" paddingTop="md">
					{head}
					{table}
					{pager}
				</Stack>
			</DetailPage>
		)
	}
	return (
		<ListPage aria-busy={props.busy}>
			<Stack paddingY="md">{head}</Stack>
			{table}
			{pager}
		</ListPage>
	)
}
