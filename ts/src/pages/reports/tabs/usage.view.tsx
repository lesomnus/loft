/**
 * How what may be booked was used in a period.
 *
 * @module
 */

import { Button, List, ResourceLink, Stack, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScrollArea, Text } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'
import { FiguresRow } from '../figures-row.js'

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

const all = (v: UsageNumbers) => [
	{ label: '예약', value: v.reservations },
	{ label: '이용', value: v.used },
	{ label: '노쇼', value: v.noShows },
	{ label: '이용률', value: v.share },
	{ label: '예약 시간', value: `${v.booked}시간` },
	{ label: '이용 시간', value: `${v.usedFor}시간` },
	{ label: '예약 없이 나감', value: v.handed },
	{ label: '그 시간', value: `${v.handedFor}시간` },
]

/** Those that matter in a line: how often it was booked and used, and what went another way. */
function said(v: UsageNumbers): string[] {
	return [
		...(v.reservations === '0' && v.handed !== '0' ? [] : [`예약 ${v.reservations}`, `이용 ${v.used}`]),
		...(v.share === '-' ? [] : [`이용률 ${v.share}`]),
		...(v.noShows === '0' ? [] : [`노쇼 ${v.noShows}`]),
		...(v.handed === '0' ? [] : [`예약 없이 나감 ${v.handed}`]),
	]
}

/** Neither booked nor handed over. */
const idle = (v: UsageNumbers) => v.reservations === '0' && v.handed === '0'

export default function UsageView(props: UsageViewProps): ReactNode {
	const narrow = useNarrow()
	const [whole, setWhole] = useState(false)
	const { total } = props
	const hidden = props.rows.filter(idle).length
	const rows = whole ? props.rows : props.rows.filter((r) => !idle(r))
	const more = hidden > 0 && (
		<Stack direction="row" justify="center">
			<Button variant="outline" aria-expanded={whole} onClick={() => setWhole(!whole)}>
				{whole ? '값이 없는 자원 숨기기' : `값이 없는 자원 ${hidden}개 보기`}
			</Button>
		</Stack>
	)
	if (narrow) {
		return (
			<Stack gap="md">
				<List dividers aria-label="자원별 이용률">
					{rows.map((r) => (
						<FiguresRow
							key={r.id}
							href={r.href}
							name={r.name}
							title={`${r.name}${r.units > 1 ? ` ×${r.units}` : ''}`}
							about={`${r.tag} · ${r.kind}`}
							said={said(r)}
							all={all(r)}
						/>
					))}
					<FiguresRow name="합계" title={<strong>합계</strong>} said={said(total)} all={all(total)} />
				</List>
				{more}
			</Stack>
		)
	}
	return (
		<Stack gap="md">
		<TableScrollArea scrollbarLabel="자원별 이용률 스크롤" scrollbarOffset={0} style={{ height: 'auto', flex: 'none' }}>
			<Table aria-label="자원별 이용률" style={{ minWidth: 920 }}>
				<TableHeader>
					<TableRow>
						<TableHead style={{ width: '24%' }}>자원</TableHead>
						<TableHead style={{ width: 60 }}>종류</TableHead>
						<TableHead align="right">예약</TableHead>
						<TableHead align="right">이용</TableHead>
						<TableHead align="right">노쇼</TableHead>
						<TableHead align="right">예약 시간</TableHead>
						<TableHead align="right">이용 시간</TableHead>
						<TableHead align="right">이용률</TableHead>
						<TableHead align="right">예약 없이 나감</TableHead>
						<TableHead align="right">그 시간</TableHead>
					</TableRow>
				</TableHeader>
				<TableBody>
					{rows.map((r) => (
						<TableRow key={r.id}>
							<TableCell>
								<ResourceLink plain href={r.href}>
									<Text variant="mono">{r.tag}</Text> {r.name} {r.units > 1 && <Text color="muted">×{r.units}</Text>}
								</ResourceLink>
							</TableCell>
							<TableCell>{r.kind}</TableCell>
							<TableCell align="right">{r.reservations}</TableCell>
							<TableCell align="right">{r.used}</TableCell>
							<TableCell align="right">{r.noShows === '0' ? r.noShows : <Text color="warning">{r.noShows}</Text>}</TableCell>
							<TableCell align="right">{r.booked}</TableCell>
							<TableCell align="right">{r.usedFor}</TableCell>
							<TableCell align="right">{r.share}</TableCell>
							<TableCell align="right">{r.handed}</TableCell>
							<TableCell align="right">{r.handedFor}</TableCell>
						</TableRow>
					))}
					<TableRow>
						<TableCell>
							<strong>합계</strong>
						</TableCell>
						<TableCell />
						<TableCell align="right">{total.reservations}</TableCell>
						<TableCell align="right">{total.used}</TableCell>
						<TableCell align="right">{total.noShows}</TableCell>
						<TableCell align="right">{total.booked}</TableCell>
						<TableCell align="right">{total.usedFor}</TableCell>
						<TableCell align="right">{total.share}</TableCell>
						<TableCell align="right">{total.handed}</TableCell>
						<TableCell align="right">{total.handedFor}</TableCell>
					</TableRow>
				</TableBody>
			</Table>
		</TableScrollArea>
			{more}
		</Stack>
	)
}
