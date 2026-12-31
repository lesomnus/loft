/**
 * What each count of a period found, and what was done about it.
 *
 * @module
 */

import { List, ListItem, ResourceLink, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScrollArea, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'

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

export default function CountsView(props: CountsViewProps): ReactNode {
	const narrow = useNarrow()
	const { columns } = props
	if (narrow) {
		return (
			<List dividers aria-label="실사별 결과">
				{props.rows.map((r) => (
					<ListItem
						key={r.id}
						href={r.href}
						truncate={false}
						title={r.name}
						description={[r.scope, r.started, ...columns.flatMap((c, i) => (r.numbers[i]?.value === '0' ? [] : [`${c} ${r.numbers[i]?.value}`]))].filter(Boolean).join(' · ')}
						trailing={<Text color="value">{r.status}</Text>}
					/>
				))}
			</List>
		)
	}
	return (
		<TableScrollArea scrollbarLabel="실사별 결과 스크롤" scrollbarOffset={0} style={{ height: 'auto', flex: 'none' }}>
			<Table aria-label="실사별 결과" style={{ minWidth: 900 }}>
				<TableHeader>
					<TableRow>
						<TableHead style={{ width: '18%' }}>실사</TableHead>
						<TableHead>범위</TableHead>
						<TableHead style={{ width: 70 }}>상태</TableHead>
						<TableHead style={{ width: 90 }}>시작</TableHead>
						{columns.map((c) => (
							<TableHead key={c} align="right">
								{c}
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{props.rows.map((r) => (
						<TableRow key={r.id}>
							<TableCell>
								<ResourceLink plain href={r.href}>{r.name}</ResourceLink>
							</TableCell>
							<TableCell>{r.scope}</TableCell>
							<TableCell>{r.status}</TableCell>
							<TableCell>{r.started}</TableCell>
							{r.numbers.map((v, i) => (
								<TableCell key={i} align="right">
									{v.tone === undefined ? v.value : <Text color={v.tone}>{v.value}</Text>}
								</TableCell>
							))}
						</TableRow>
					))}
				</TableBody>
			</Table>
		</TableScrollArea>
	)
}
