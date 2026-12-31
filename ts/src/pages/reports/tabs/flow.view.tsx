/**
 * How each stock moved in a period: what it began with, what came and went, and what it ended with.
 *
 * @module
 */

import { ResourceTable, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'
import { figures } from '../figures.js'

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
	const narrow = useNarrow()
	const said = (name: string, v: string) => (narrow ? `${name} ${v}` : v)
	return (
		<ResourceTable
			label="재고별 입출고"
			collapseAt={700}
			fillHeight={false}
			columns={[
				{ key: 'name', header: '재고', width: 170, grow: true, narrow: 'primary' },
				{ key: 'where', header: '위치', width: 80 },
				figures('opening', '기초', 56, 'details'),
				figures('received', '입고', 56),
				figures('returned', '반납', 56, 'details'),
				figures('transferredIn', '이동 입고', 78, 'details'),
				figures('consumed', '사용', 56),
				figures('issued', '지급', 56, 'details'),
				figures('transferredOut', '이동 출고', 78, 'details'),
				figures('converted', '자산 전환', 78, 'details'),
				figures('adjusted', '조정', 56, 'details'),
				figures('closing', '기말', 64, 'primary'),
			]}
		>
			{props.rows.map((r) => (
				<TableRow key={r.id}>
					<TableCell>
						{r.name} <Text color="muted">({r.unit})</Text>
					</TableCell>
					<TableCell>{r.where}</TableCell>
					<TableCell align="right">{r.opening}</TableCell>
					<TableCell align="right">{said('입고', r.received)}</TableCell>
					<TableCell align="right">{r.returned}</TableCell>
					<TableCell align="right">{r.transferredIn}</TableCell>
					<TableCell align="right">{said('사용', r.consumed)}</TableCell>
					<TableCell align="right">{r.issued}</TableCell>
					<TableCell align="right">{r.transferredOut}</TableCell>
					<TableCell align="right">{r.converted}</TableCell>
					<TableCell align="right">{r.adjusted}</TableCell>
					<TableCell align="right">
						<strong>{said('기말', r.closing)}</strong>
					</TableCell>
				</TableRow>
			))}
		</ResourceTable>
	)
}
