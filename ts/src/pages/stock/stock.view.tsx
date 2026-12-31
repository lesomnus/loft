/**
 * What is kept by the count: how many of each there are and where, and what
 * can be done with them.
 *
 * @module
 */

import {
	ActionMenu,
	Badge,
	Button,
	DetailPage,
	EmptyState,
	ListPage,
	PageHeader,
	Pagination,
	ResourceTable,
	Stack,
	TableCell,
	TableRow,
	Text,
} from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { phoneRows, useNarrow, usePages } from '../../app/hooks.js'
import type { Loaded } from '../../app/view.js'

/** What is done to a stock, and reading what was. */
export type Mode = 'consume' | 'receive' | 'adjust' | 'transfer' | 'convert' | 'history'

const words: Record<Mode, string> = { consume: '사용', receive: '입고', adjust: '조정', transfer: '이동', convert: '자산으로', history: '내역' }

export type StockRow = {
	id: string
	name: string
	model: string
	where: string
	/** How many there are, with the unit. */
	quantity: string
	/** As few as it should be told of, and empty for a stock nobody is told of. */
	threshold: string
	low: boolean
}

export type StockViewProps = {
	stocks: Loaded<StockRow[]>
	/** What whoever is signed in may do. */
	modes: Mode[]
	onOpen: (id: string, mode: Mode) => void
	/** Not there for somebody who may not. */
	onAdd?: () => void
}

export default function StockView(props: StockViewProps): ReactNode {
	const { stocks, modes, onOpen } = props
	const narrow = useNarrow()
	const { rows, ...pages } = usePages(stocks.data ?? [])

	const head = (
		<PageHeader
			title="재고"
			description="하나하나 추적하지 않는 소모품과 비품을 수량으로 관리합니다. 기준 이하로 떨어지면 관리자에게 알립니다."
			actions={
				props.onAdd !== undefined && (
					<Button variant="solid" onClick={props.onAdd}>
						+ 재고 품목
					</Button>
				)
			}
		/>
	)
	const none = <EmptyState size="compact" titleAs="p" title="재고 품목이 없습니다." />

	/** The usual ones as buttons, and the others behind one more. */
	const actions = (s: StockRow, usual: Mode[]) => {
		const more = modes.filter((m) => !usual.includes(m))
		return (
			<Stack direction="row" align="center" justify="end" gap="xs">
				{usual
					.filter((m) => modes.includes(m))
					.map((m) => (
						<Button key={m} onClick={() => onOpen(s.id, m)}>
							{words[m]}
						</Button>
					))}
				{more.length > 0 && <ActionMenu label={`${s.name} 더 보기`} items={more.map((m) => ({ label: words[m], run: () => onOpen(s.id, m) }))} />}
			</Stack>
		)
	}
	const pager = <Pagination zeroBased page={pages.page} pages={pages.pages} onPageChange={pages.onPage} />

	const end = (text: string) => (
		<Text as="div" align="end">
			{text}
		</Text>
	)
	const table = (
		<ResourceTable
			label="재고"
			query={stocks}
			empty={none}
			collapseAt={760}
			fillHeight={!narrow}
			style={narrow ? phoneRows : undefined}
			columns={[
				{ key: 'name', header: '품목', width: 110, grow: true, narrow: 'primary' },
				{ key: 'quantity', header: end('수량'), width: 110 },
				{ key: 'threshold', header: end('기준'), width: 44 },
				{ key: 'where', header: <Text style={{ paddingInlineStart: narrow ? 0 : 16 }}>보관 장소</Text>, width: 100, grow: true },
				{ key: 'do', header: '', width: narrow ? 112 : 208, narrow: 'primary' },
			]}
		>
			{rows.map((s) => (
				<TableRow key={s.id}>
					<TableCell>
						<Stack>
							<Text weight="medium" size={narrow ? 'lg' : undefined}>{s.name}</Text>
							{s.model !== s.name && <Text variant="caption">{s.model}</Text>}
						</Stack>
					</TableCell>
					<TableCell>
						<Stack direction="row" align="center" justify="end" gap="xs">
							{s.low && <Badge tone="danger">부족</Badge>}
							<Text color={s.low ? 'danger' : 'value'} weight={narrow ? 'semibold' : undefined} wrap="nowrap">
								{s.quantity}
							</Text>
						</Stack>
					</TableCell>
					<TableCell>
						<Text as="div" align="end" color="muted">
							{narrow ? s.threshold && `기준 ${s.threshold}` : s.threshold || '-'}
						</Text>
					</TableCell>
					<TableCell>
						<Text lines={2} style={narrow ? undefined : { paddingInlineStart: 16 }}>{s.where || (narrow ? undefined : '-')}</Text>
					</TableCell>
					<TableCell>{actions(s, narrow ? ['consume'] : ['consume', 'receive', 'history'])}</TableCell>
				</TableRow>
			))}
		</ResourceTable>
	)

	if (narrow) {
		return (
			<DetailPage scrollbarLabel="재고 스크롤">
				<Stack gap="md" paddingTop="md">
					{head}
					{table}
					{pager}
				</Stack>
			</DetailPage>
		)
	}
	return (
		<ListPage>
			<Stack paddingY="md">{head}</Stack>
			{table}
			{pager}
		</ListPage>
	)
}
