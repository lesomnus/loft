/**
 * What there is, by its type or by where it is, in each status.
 *
 * @module
 */

import { List, ListItem, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScrollArea, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'

export type CensusRow = {
	id: string
	name: string
	/** A place's: what it is in, as `본사 › 3층 › `. */
	path: string
	tag: string
	total: string
	/** A place's: with what is in the places within it. */
	within: string
	/** How many in each status, in the order of `statuses`. */
	counts: string[]
}

export type CensusViewProps = {
	/** Counted by place, and not by type. */
	places: boolean
	/** 사용중, 분실. */
	statuses: string[]
	rows: CensusRow[]
	total?: CensusRow
}

/** A row's statuses on a phone: those it has any in. */
function some(statuses: string[], r: CensusRow): string {
	return statuses.flatMap((s, i) => (r.counts[i] === '0' ? [] : [`${s} ${r.counts[i]}`])).join(' · ')
}

export default function CensusView(props: CensusViewProps): ReactNode {
	const narrow = useNarrow()
	const { places, statuses, total } = props
	const label = places ? '위치별 자산' : '유형별 자산'
	if (narrow) {
		return (
			<List dividers aria-label={label}>
				{props.rows.map((r) => (
					<ListItem
						key={r.id}
						truncate={false}
						title={r.path + r.name}
						description={[r.tag, places ? `하위 포함 ${r.within}` : '', some(statuses, r)].filter(Boolean).join(' · ')}
						trailing={<Text color="value">{r.total}</Text>}
					/>
				))}
				{total !== undefined && (
					<ListItem truncate={false} title={<strong>합계</strong>} description={some(statuses, total)} trailing={<strong>{total.total}</strong>} />
				)}
			</List>
		)
	}
	return (
		<TableScrollArea scrollbarLabel="자산 현황 스크롤" scrollbarOffset={0} style={{ height: 'auto', flex: 'none' }}>
			<Table aria-label={label} style={{ minWidth: places ? 900 : 640 }}>
				<TableHeader>
					<TableRow>
						<TableHead>{places ? '위치' : '유형'}</TableHead>
						{places && <TableHead>태그</TableHead>}
						<TableHead align="right">합계</TableHead>
						{places && <TableHead align="right">하위 포함</TableHead>}
						{statuses.map((s) => (
							<TableHead key={s} align="right">
								{s}
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{props.rows.map((r) => (
						<TableRow key={r.id}>
							<TableCell>
								{r.path !== '' && <Text color="muted">{r.path}</Text>}
								{r.name}
							</TableCell>
							{places && <TableCell>{r.tag}</TableCell>}
							<TableCell align="right"><strong>{r.total}</strong></TableCell>
							{places && <TableCell align="right">{r.within}</TableCell>}
							{r.counts.map((v, i) => (
								<TableCell key={i} align="right">
									{v}
								</TableCell>
							))}
						</TableRow>
					))}
					{total !== undefined && (
						<TableRow>
							<TableCell>
								<strong>합계</strong>
							</TableCell>
							{places && <TableCell />}
							<TableCell align="right">
								<strong>{total.total}</strong>
							</TableCell>
							{places && <TableCell align="right">{total.within}</TableCell>}
							{total.counts.map((v, i) => (
								<TableCell key={i} align="right">
									{v}
								</TableCell>
							))}
						</TableRow>
					)}
				</TableBody>
			</Table>
		</TableScrollArea>
	)
}
