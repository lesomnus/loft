/**
 * Work on assets: repairs, inspections, maintenance; a table whose rows are
 * a list on a phone.
 *
 * @module
 */

import {
	Badge,
	Button,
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
import type { Loaded, Mark, Option } from '../../app/view.js'

export type WorkRow = {
	id: string
	/** 수리, 점검, 정비 or RMA. */
	kind: string
	name: string
	/** What else there is to it: that it comes again, that it blocks bookings. */
	notes: string[]
	/** Nothing until it is read. */
	asset?: { id: string; tag: string; name: string }
	/** When it starts, or, not `planned`, when it was reported. */
	when: string
	planned: boolean
	cost?: string
	state: Mark
}

export type WorkViewProps = {
	orders: Loaded<WorkRow[]>
	/** What is drawn is of the filter before, until this one's is here. */
	busy?: boolean
	status: string
	statuses: Option[]
	onStatus: (v: string) => void
	page: number
	pages: number
	onPage: (page: number) => void
	onOpen: (id: string) => void
	/** What a work order is to who is signed in: 작업 등록 or 고장 신고. */
	addLabel: string
	onAdd: () => void
}

export default function WorkView(props: WorkViewProps): ReactNode {
	const narrow = useNarrow()
	const { orders } = props
	const rows = orders.data ?? []

	const head = (
		<Stack gap="md">
			<PageHeader
				title="작업"
				description="수리, 점검, 정비. 막아 두기를 켠 작업은 그 시간 동안 예약을 받지 않습니다."
				actions={
					<Button variant="solid" onClick={props.onAdd}>
						+ {props.addLabel}
					</Button>
				}
			/>
			<Stack role="search" aria-label="작업 거르기" direction="row">
				<FormField label="상태" width={160}>
					<ValueMenu label="상태" value={props.status} options={props.statuses} choose={props.onStatus} alignItemWithTrigger />
				</FormField>
			</Stack>
		</Stack>
	)
	const empty = <EmptyState size="compact" titleAs="p" title="작업이 없습니다." role="status" />
	const pager = <Pagination zeroBased page={props.page} pages={props.pages} onPageChange={props.onPage} />

	const table = (
		<ResourceTable
			label="작업"
			query={orders}
			empty={empty}
			collapseAt={760}
			fillHeight={!narrow}
			style={narrow ? phoneRows : undefined}
			columns={[
				{ key: 'kind', header: '구분', width: 80, narrow: 'secondary' },
				{ key: 'name', header: '작업', width: 220, grow: true, narrow: 'primary' },
				{ key: 'asset', header: '자산', width: 190, grow: true },
				{ key: 'when', header: '일정', width: 170 },
				{ key: 'cost', header: '비용', width: 110 },
				{ key: 'state', header: '상태', width: narrow ? 44 : 90, narrow: 'primary' },
			]}
		>
			{rows.map((w) => (
				<TableRow key={w.id}>
					<TableCell>
						{narrow ? [w.kind, ...w.notes].join(' · ') : <Badge>{w.kind}</Badge>}
					</TableCell>
					<TableCell>
						<Stack>
							<ResourceLink plain aria-haspopup="dialog" onClick={() => props.onOpen(w.id)}>
								{w.name}
							</ResourceLink>
							{!narrow && w.notes.length > 0 && <Text variant="caption">{w.notes.join(' · ')}</Text>}
						</Stack>
					</TableCell>
					<TableCell>
						{w.asset === undefined ? (
							'-'
						) : (
							<ResourceLink plain href={`/assets/${w.asset.id}`}>
								<Text variant="mono">{w.asset.tag}</Text> {w.asset.name}
							</ResourceLink>
						)}
					</TableCell>
					<TableCell>
						<Text color={w.planned ? undefined : 'muted'}>{w.when}</Text>
					</TableCell>
					<TableCell>{w.cost ?? (narrow ? undefined : '-')}</TableCell>
					<TableCell>
						<Badge tone={w.state.tone}>{w.state.word}</Badge>
					</TableCell>
				</TableRow>
			))}
		</ResourceTable>
	)

	if (narrow) {
		return (
			<DetailPage scrollbarLabel="작업 스크롤" aria-busy={props.busy}>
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
