/**
 * What was ordered, and whether it came.
 *
 * @module
 */

import {
	Badge,
	Button,
	DetailPage,
	EmptyState,
	ListPage,
	PageHeader,
	Pagination,
	ResourceLink,
	ResourceTable,
	Stack,
	TableCell,
	TableRow,
	Text,
} from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow, usePages } from '../../app/hooks.js'
import type { Loaded, Mark } from '../../app/view.js'

export type PurchaseRow = { id: string; name: string; /** The number the vendor knows it by. */ reference: string; vendor: string; ordered: string; total: string; state: Mark }

export type PurchasesViewProps = {
	purchases: Loaded<PurchaseRow[]>
	/** What is drawn is in the order before, until this one's is here. */
	busy?: boolean
	order: 'newest' | 'oldest'
	onOrder: (v: 'newest' | 'oldest') => void
	onAdd: () => void
}

export default function PurchasesView(props: PurchasesViewProps): ReactNode {
	const { purchases } = props
	const narrow = useNarrow()
	const { rows, ...pages } = usePages(purchases.data ?? [])
	const open = (p: PurchaseRow) => `/purchases?open=${p.id}`

	const head = (
		<Stack gap="md">
			<PageHeader
				title="구매"
				description="주문한 것을 적어 두고, 도착하면 입고 처리해 자산이나 재고로 등록합니다."
				actions={
					<Button variant="solid" onClick={props.onAdd}>
						+ 구매 등록
					</Button>
				}
			/>
		</Stack>
	)
	const none = <EmptyState size="compact" titleAs="p" title="구매 기록이 없습니다." />
	const pager = <Pagination zeroBased page={pages.page} pages={pages.pages} onPageChange={pages.onPage} />

	const table = (
		<ResourceTable
			label="구매"
			query={purchases}
			empty={none}
			collapseAt={760}
			fillHeight={!narrow}
			// Either way is the server's reading, from its newest or from its oldest.
			sort={{ key: 'ordered', direction: props.order === 'newest' ? 'descending' : 'ascending' }}
			onSortChange={(v) => props.onOrder(v.direction === 'ascending' ? 'oldest' : 'newest')}
			columns={[
				{ key: 'name', header: '구매', width: 140, grow: true, narrow: 'primary' },
				{ key: 'reference', header: '주문 번호', width: 110 },
				{ key: 'vendor', header: '업체', width: 70, grow: true },
				{ key: 'ordered', header: '주문일', width: 100, sortable: true },
				{
					key: 'total',
					header: (
						<Text as="div" align="end" style={{ paddingInlineEnd: 16 }}>
							금액
						</Text>
					),
					width: 106,
				},
				{ key: 'state', header: '상태', width: 72, narrow: 'primary' },
			]}
		>
			{rows.map((p) => (
				<TableRow key={p.id}>
					<TableCell>
						<ResourceLink plain href={open(p)}>{p.name}</ResourceLink>
					</TableCell>
					<TableCell>
						<Text color="muted" truncate title={p.reference}>
							{p.reference || (narrow ? undefined : '-')}
						</Text>
					</TableCell>
					<TableCell>{p.vendor || (narrow ? undefined : '-')}</TableCell>
					<TableCell>{p.ordered}</TableCell>
					<TableCell>
						<Text as="div" align="end" style={{ paddingInlineEnd: 16 }} wrap="nowrap">
							{p.total}
						</Text>
					</TableCell>
					<TableCell>
						<Badge tone={p.state.tone}>{p.state.word}</Badge>
					</TableCell>
				</TableRow>
			))}
		</ResourceTable>
	)

	if (narrow) {
		return (
			<DetailPage scrollbarLabel="구매 스크롤" aria-busy={props.busy}>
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
