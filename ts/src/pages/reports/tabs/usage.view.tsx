/**
 * How what may be booked was used in a period.
 *
 * @module
 */

import { Button, ResourceLink, ResourceTable, Stack, TableCell, TableRow, Text } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'
import { figures } from '../figures.js'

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
	const narrow = useNarrow()
	const [whole, setWhole] = useState(false)
	const { total } = props
	const hidden = props.rows.filter(idle).length
	const rows = whole ? props.rows : props.rows.filter((r) => !idle(r))
	const said = (name: string, v: string) => (narrow ? `${name} ${v}` : v)
	const hours = (v: string) => (narrow ? `${v}시간` : v)
	const numbers = (v: UsageNumbers) => (
		<>
			<TableCell align="right">{said('예약', v.reservations)}</TableCell>
			<TableCell align="right">{said('이용', v.used)}</TableCell>
			<TableCell align="right">
				<Text color={v.noShows === '0' ? undefined : 'warning'}>{v.noShows}</Text>
			</TableCell>
			<TableCell align="right">{hours(v.booked)}</TableCell>
			<TableCell align="right">{hours(v.usedFor)}</TableCell>
			<TableCell align="right">{narrow ? v.share !== '-' && `이용률 ${v.share}` : v.share}</TableCell>
			<TableCell align="right">{narrow ? v.handed !== '0' && `예약 없이 나감 ${v.handed}` : v.handed}</TableCell>
			<TableCell align="right">{hours(v.handedFor)}</TableCell>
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
					figures('reservations', '예약', 56),
					figures('used', '이용', 56),
					figures('noShows', '노쇼', 56, 'details'),
					figures('booked', '예약 시간', 78, 'details'),
					figures('usedFor', '이용 시간', 78, 'details'),
					figures('share', '이용률', 68),
					figures('handed', '예약 없이 나감', 108),
					{ ...figures('handedFor', '그 시간', 68, 'details'), label: '예약 없이 나간 시간' },
				]}
			>
				{rows.map((r) => (
					<TableRow key={r.id}>
						<TableCell>
							<ResourceLink plain href={r.href}>
								{!narrow && <Text variant="mono">{r.tag}</Text>} {r.name} {r.units > 1 && <Text color="muted">×{r.units}</Text>}
							</ResourceLink>
						</TableCell>
						<TableCell>{narrow ? `${r.tag} · ${r.kind}` : r.kind}</TableCell>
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
