/**
 * What there is, by its type or by where it is, in each status.
 *
 * @module
 */

import { ResourceTable, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'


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
	const { places, statuses, total } = props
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
			<TableCell>
				<strong>{r.total}</strong>
			</TableCell>
			{places && <TableCell>{r.within}</TableCell>}
			{r.counts.map((v, i) => (
				<TableCell key={i}>
					{v}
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
				{ key: 'total', header: '합계', width: 64, align: 'end', narrow: 'primary' },
				...(places ? [{ key: 'within', header: '하위 포함', width: 84, align: 'end', narrowLabel: true, narrowEmpty: '0' } as const] : []),
				...statuses.map((s) => ({ key: s, header: s, width: 68, align: 'end', narrowLabel: true, narrowEmpty: '0' }) as const),
			]}
		>
			{props.rows.map((r) => row(r, false))}
			{total !== undefined && row(total, true)}
		</ResourceTable>
	)
}
