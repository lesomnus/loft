/**
 * How each stock moved in a period: what it began with, what came and went, and what it ended with.
 *
 * @module
 */

import { List, ListItem, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScrollArea, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'

export type FlowRow = {
	id: string
	name: string
	unit: string
	where: string
	opening: string
	received: string
	returned: string
	transferredIn: string
	consumed: string
	issued: string
	transferredOut: string
	converted: string
	/** With its sign, as `+3`. */
	adjusted: string
	closing: string
}

export type FlowViewProps = { rows: FlowRow[] }

/** What moved, on a phone: only what did. */
function said(r: FlowRow): string {
	const moves: [string, string][] = [
		['입고', r.received],
		['반납', r.returned],
		['이동 입고', r.transferredIn],
		['사용', r.consumed],
		['지급', r.issued],
		['이동 출고', r.transferredOut],
		['자산 전환', r.converted],
		['조정', r.adjusted],
	]
	return moves.flatMap(([word, v]) => (v === '0' ? [] : [`${word} ${v}`])).join(' · ')
}

export default function FlowView(props: FlowViewProps): ReactNode {
	const narrow = useNarrow()
	if (narrow) {
		return (
			<List dividers aria-label="재고별 입출고">
				{props.rows.map((r) => (
					<ListItem
						key={r.id}
						truncate={false}
						title={`${r.name} (${r.unit})`}
						description={[r.where, `기초 ${r.opening}`, said(r)].filter(Boolean).join(' · ')}
						trailing={<Text color="value">기말 {r.closing}</Text>}
					/>
				))}
			</List>
		)
	}
	return (
		<TableScrollArea scrollbarLabel="재고별 입출고 스크롤" scrollbarOffset={0} style={{ height: 'auto', flex: 'none' }}>
			<Table aria-label="재고별 입출고" style={{ minWidth: 900 }}>
				<TableHeader>
					<TableRow>
						<TableHead style={{ width: '20%' }}>재고</TableHead>
						<TableHead>위치</TableHead>
						<TableHead align="right">기초</TableHead>
						<TableHead align="right">입고</TableHead>
						<TableHead align="right">반납</TableHead>
						<TableHead align="right">이동 입고</TableHead>
						<TableHead align="right">사용</TableHead>
						<TableHead align="right">지급</TableHead>
						<TableHead align="right">이동 출고</TableHead>
						<TableHead align="right">자산 전환</TableHead>
						<TableHead align="right">조정</TableHead>
						<TableHead align="right">기말</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{props.rows.map((r) => (
						<TableRow key={r.id}>
							<TableCell>
								{r.name} <Text color="muted">({r.unit})</Text>
							</TableCell>
							<TableCell>{r.where}</TableCell>
							<TableCell align="right">{r.opening}</TableCell>
							<TableCell align="right">{r.received}</TableCell>
							<TableCell align="right">{r.returned}</TableCell>
							<TableCell align="right">{r.transferredIn}</TableCell>
							<TableCell align="right">{r.consumed}</TableCell>
							<TableCell align="right">{r.issued}</TableCell>
							<TableCell align="right">{r.transferredOut}</TableCell>
							<TableCell align="right">{r.converted}</TableCell>
							<TableCell align="right">{r.adjusted}</TableCell>
							<TableCell align="right"><strong>{r.closing}</strong></TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>
		</TableScrollArea>
	)
}
