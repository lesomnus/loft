/**
 * How what may be booked was used in a period.
 *
 * @module
 */

import { List, ListItem, ResourceLink, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableScrollArea, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'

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

/** The numbers on a phone, where there are no columns to say what each is. */
function said(v: UsageNumbers): string {
	return `예약 ${v.reservations} · 이용 ${v.used} · 노쇼 ${v.noShows} · ${v.booked}시간 중 ${v.usedFor}시간 · 예약 없이 나감 ${v.handed} (${v.handedFor}시간)`
}

export default function UsageView(props: UsageViewProps): ReactNode {
	const narrow = useNarrow()
	const { total } = props
	if (narrow) {
		return (
			<List dividers aria-label="자원별 이용률">
				{props.rows.map((r) => (
					<ListItem
						key={r.id}
						href={r.href}
						truncate={false}
						title={`${r.name}${r.units > 1 ? ` ×${r.units}` : ''}`}
						description={`${r.tag} · ${r.kind} · ${said(r)}`}
						trailing={<Text color="value">{r.share}</Text>}
					/>
				))}
				<ListItem truncate={false} title={<strong>합계</strong>} description={said(total)} trailing={<strong>{total.share}</strong>} />
			</List>
		)
	}
	return (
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
					{props.rows.map((r) => (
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
	)
}
