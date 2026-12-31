/**
 * What each count of a period found, and what was done about it.
 *
 * @module
 */

import { List, ResourceLink, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScrollArea, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'
import { FiguresRow } from '../figures-row.js'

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
	// What was there, what was not, and what nobody settled yet.
	const shown = [0, 2, 7].filter((i) => i < columns.length)
	if (narrow) {
		return (
			<List dividers aria-label="실사별 결과">
				{props.rows.map((r) => (
					<FiguresRow
						key={r.id}
						href={r.href}
						name={r.name}
						title={r.name}
						about={[r.scope, r.started, r.status].filter(Boolean).join(' · ')}
						said={shown.map((i) => `${columns[i]} ${r.numbers[i]?.value}`)}
						all={columns.map((label, i) => ({ label, value: r.numbers[i]?.value ?? '0' }))}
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
