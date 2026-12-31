/**
 * What each count of a period found, and what was done about it.
 *
 * @module
 */

import { ResourceLink, ResourceTable, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'
import { figures } from '../figures.js'

export type CountRow = {
	id: string
	href: string
	name: string
	scope: string
	status: string
	started: string
	/** How many of each finding and then of each settling, in the order of `columns`. */
	numbers: { value: string; tone?: 'danger' | 'warning' }[]
}

export type CountsViewProps = {
	/** 확인, 미발견, 분실 처리. */
	columns: string[]
	rows: CountRow[]
}

// On a phone, in the row: what was there, what was not, and what nobody settled yet.
const shown = [0, 2, 7]

export default function CountsView(props: CountsViewProps): ReactNode {
	const narrow = useNarrow()
	const { columns } = props
	return (
		<ResourceTable
			label="실사별 결과"
			collapseAt={700}
			fillHeight={false}
			columns={[
				{ key: 'name', header: '실사', width: 150, grow: true, narrow: 'primary' },
				{ key: 'scope', header: '범위', width: 70 },
				{ key: 'status', header: '상태', width: 60 },
				{ key: 'started', header: '시작', width: 104 },
				...columns.map((c, i) => figures(c, c, 68, shown.includes(i) ? 'secondary' : 'details')),
			]}
		>
			{props.rows.map((r) => (
				<TableRow key={r.id}>
					<TableCell>
						<ResourceLink plain href={r.href}>
							{r.name}
						</ResourceLink>
					</TableCell>
					<TableCell>{r.scope}</TableCell>
					<TableCell>{r.status}</TableCell>
					<TableCell>{r.started}</TableCell>
					{r.numbers.map((v, i) => (
						<TableCell key={i} align="right">
							<Text color={v.tone}>{narrow && shown.includes(i) ? `${columns[i]} ${v.value}` : v.value}</Text>
						</TableCell>
					))}
				</TableRow>
			))}
		</ResourceTable>
	)
}
