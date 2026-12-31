/**
 * What there is, by its type or by where it is, in each status.
 *
 * @module
 */

import { ResourceTable, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'
import { figures } from '../figures.js'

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

export default function CensusView(props: CensusViewProps): ReactNode {
	const narrow = useNarrow()
	const { places, statuses, total } = props
	// On a phone a number has no name over it, and one that is none is not worth a word.
	const said = (name: string, v: string) => (narrow ? v !== '0' && `${name} ${v}` : v)
	const row = (r: CensusRow, sum: boolean) => (
		<TableRow key={r.id}>
			<TableCell>
				{sum ? (
					<strong>합계</strong>
				) : (
					<>
						{r.path !== '' && <Text color="muted">{r.path}</Text>}
						{r.name}
					</>
				)}
			</TableCell>
			{places && <TableCell>{r.tag}</TableCell>}
			<TableCell align="right">
				<strong>{r.total}</strong>
			</TableCell>
			{places && <TableCell align="right">{said('하위 포함', r.within)}</TableCell>}
			{r.counts.map((v, i) => (
				<TableCell key={i} align="right">
					{said(statuses[i], v)}
				</TableCell>
			))}
		</TableRow>
	)
	return (
		<ResourceTable
			label={places ? '위치별 자산' : '유형별 자산'}
			collapseAt={700}
			fillHeight={false}
			columns={[
				{ key: 'name', header: places ? '위치' : '유형', width: 200, grow: true, narrow: 'primary' },
				...(places ? [{ key: 'tag', header: '태그', width: 90 }] : []),
				figures('total', '합계', 64, 'primary'),
				...(places ? [figures('within', '하위 포함', 84)] : []),
				...statuses.map((s) => figures(s, s, 68)),
			]}
		>
			{props.rows.map((r) => row(r, false))}
			{total !== undefined && row(total, true)}
		</ResourceTable>
	)
}
