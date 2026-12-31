/**
 * How what may be booked was used in a period.
 *
 * @module
 */

import { Button, ResourceLink, ResourceTable, Stack, TableCell, TableRow, Text } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'


export type UsageNumbers = {
	reservations: string
	used: string
	noShows: string
	/** Hours, as `1.5`: booked, and used of them. */
	booked: string
	usedFor: string
	/** Used of what was booked, as `80%`. */
	share: string
	/** Handed over with no booking, and for how many hours. */
	handed: string
	handedFor: string
}

export type UsageRow = UsageNumbers & { id: string; href: string; tag: string; name: string; units: number; kind: string }

export type UsageViewProps = { rows: UsageRow[]; total: UsageNumbers }

/** Neither booked nor handed over. */
const idle = (v: UsageNumbers) => v.reservations === '0' && v.handed === '0'

export default function UsageView(props: UsageViewProps): ReactNode {
	const [whole, setWhole] = useState(false)
	const { total } = props
	const hidden = props.rows.filter(idle).length
	const rows = whole ? props.rows : props.rows.filter((r) => !idle(r))
	const numbers = (v: UsageNumbers) => (
		<>
			<TableCell>{v.reservations}</TableCell>
			<TableCell>{v.used}</TableCell>
			<TableCell>
				<Text color={v.noShows === '0' ? undefined : 'warning'}>{v.noShows}</Text>
			</TableCell>
			<TableCell>{v.booked}</TableCell>
			<TableCell>{v.usedFor}</TableCell>
			<TableCell>{v.share}</TableCell>
			<TableCell>{v.handed}</TableCell>
			<TableCell>{v.handedFor}</TableCell>
		</>
	)
	return (
		<Stack gap="md">
			<ResourceTable
				label="자원별 이용률"
				collapseAt={700}
				fillHeight={false}
				columns={[
					{ key: 'name', header: '자원', width: 230, grow: true, narrow: 'primary' },
					{ key: 'kind', header: '종류', width: 60 },
					{ key: 'reservations', header: '예약', width: 56, align: 'end', narrowLabel: true },
					{ key: 'used', header: '이용', width: 56, align: 'end', narrowLabel: true },
					{ key: 'noShows', header: '노쇼', width: 56, align: 'end', narrow: 'details' },
					{ key: 'booked', header: '예약 시간', width: 78, align: 'end', narrow: 'details' },
					{ key: 'usedFor', header: '이용 시간', width: 78, align: 'end', narrow: 'details' },
					{ key: 'share', header: '이용률', width: 68, align: 'end', narrowLabel: true },
					{ key: 'handed', header: '예약 없이 나감', width: 108, align: 'end', narrowLabel: true, narrowEmpty: '0' },
					{ key: 'handedFor', header: '그 시간', label: '예약 없이 나간 시간', width: 68, align: 'end', narrow: 'details' },
				]}
			>
				{rows.map((r) => (
					<TableRow key={r.id}>
						<TableCell>
							<ResourceLink plain href={r.href}>
								<Text variant="mono">{r.tag}</Text> {r.name} {r.units > 1 && <Text color="muted">×{r.units}</Text>}
							</ResourceLink>
						</TableCell>
						<TableCell>{r.kind}</TableCell>
						{numbers(r)}
					</TableRow>
				))}
				<TableRow>
					<TableCell>
						<strong>합계</strong>
					</TableCell>
					<TableCell />
					{numbers(total)}
				</TableRow>
			</ResourceTable>
			{hidden > 0 && (
				<Stack direction="row" justify="center">
					<Button variant="outline" aria-expanded={whole} onClick={() => setWhole(!whole)}>
						{whole ? '값이 없는 자원 숨기기' : `값이 없는 자원 ${hidden}개 보기`}
					</Button>
				</Stack>
			)}
		</Stack>
	)
}
