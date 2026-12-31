/**
 * How each stock moved in a period: what it began with, what came and went, and what it ended with.
 *
 * @module
 */

import { ResourceTable, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'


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

export default function FlowView(props: FlowViewProps): ReactNode {
	return (
		<ResourceTable
			label="재고별 입출고"
			collapseAt={700}
			fillHeight={false}
			columns={[
				{ key: 'name', header: '재고', width: 170, grow: true, narrow: 'primary' },
				{ key: 'where', header: '위치', width: 80 },
				{ key: 'opening', header: '기초', width: 56, align: 'end', narrow: 'details' },
				{ key: 'received', header: '입고', width: 56, align: 'end', narrowLabel: true },
				{ key: 'returned', header: '반납', width: 56, align: 'end', narrow: 'details' },
				{ key: 'transferredIn', header: '이동 입고', width: 78, align: 'end', narrow: 'details' },
				{ key: 'consumed', header: '사용', width: 56, align: 'end', narrowLabel: true },
				{ key: 'issued', header: '지급', width: 56, align: 'end', narrow: 'details' },
				{ key: 'transferredOut', header: '이동 출고', width: 78, align: 'end', narrow: 'details' },
				{ key: 'converted', header: '자산 전환', width: 78, align: 'end', narrow: 'details' },
				{ key: 'adjusted', header: '조정', width: 56, align: 'end', narrow: 'details' },
				{ key: 'closing', header: '기말', width: 64, align: 'end', narrowLabel: true },
			]}
		>
			{props.rows.map((r) => (
				<TableRow key={r.id}>
					<TableCell>
						{r.name} <Text color="muted">({r.unit})</Text>
					</TableCell>
					<TableCell>{r.where}</TableCell>
					<TableCell>{r.opening}</TableCell>
					<TableCell>{r.received}</TableCell>
					<TableCell>{r.returned}</TableCell>
					<TableCell>{r.transferredIn}</TableCell>
					<TableCell>{r.consumed}</TableCell>
					<TableCell>{r.issued}</TableCell>
					<TableCell>{r.transferredOut}</TableCell>
					<TableCell>{r.converted}</TableCell>
					<TableCell>{r.adjusted}</TableCell>
					<TableCell>
						<strong>{r.closing}</strong>
					</TableCell>
				</TableRow>
			))}
		</ResourceTable>
	)
}
