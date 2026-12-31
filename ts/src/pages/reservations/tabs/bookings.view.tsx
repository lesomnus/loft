/**
 * Reservations one under another: a table whose rows are a list on
 * a phone. Each opens in its dialog.
 *
 * @module
 */

import { Badge, ResourceLink, ResourceTable, SectionHeading, Stack, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { phoneRows, useNarrow } from '../../../app/hooks.js'
import type { Loaded, Mark } from '../../../app/view.js'

export type BookingRow = {
	id: string
	when: string
	what: string
	name: string
	who: string
	state: Mark
	/** What is wrong with it, if anything. */
	wrong?: string
}

export type BookingsViewProps = {
	title: string
	bookings: Loaded<BookingRow[]>
	onOpen: (id: string) => void
}

export default function BookingsView(props: BookingsViewProps): ReactNode {
	const narrow = useNarrow()
	const { bookings } = props
	return (
		<Stack as="section" gap="sm">
			<SectionHeading title={props.title} />
			<ResourceTable
				label={props.title}
				query={bookings}
				empty="예약이 없습니다."
				collapseAt={760}
				fillHeight={false}
				style={narrow ? phoneRows : undefined}
				columns={[
					{ key: 'when', header: '언제', width: 210, narrow: 'secondary' },
					{ key: 'what', header: '무엇', width: 110 },
					{ key: 'name', header: '제목', width: 200, grow: true, narrow: 'primary' },
					{ key: 'who', header: '누구', width: 70 },
					{ key: 'state', header: '상태', width: narrow ? 72 : 200, narrow: 'primary' },
				]}
			>
				{bookings.data?.map((b) => (
					// Pressed anywhere, it opens; by keyboard its name does.
					<TableRow key={b.id} onClick={() => props.onOpen(b.id)} style={{ cursor: 'pointer' }}>
						<TableCell>
							<Text wrap="nowrap">{b.when}</Text>
						</TableCell>
						<TableCell>
							<Text color="muted">{b.what}</Text>
						</TableCell>
						<TableCell>
							<ResourceLink plain aria-haspopup="dialog" onClick={() => props.onOpen(b.id)}>
								{b.name}
							</ResourceLink>
						</TableCell>
						<TableCell>
							{b.who} {narrow && b.wrong !== undefined && <Badge tone="warning">{b.wrong}</Badge>}
						</TableCell>
						<TableCell>
							<Stack direction="row" gap="xs" wrap>
								<Badge tone={b.state.tone}>{b.state.word}</Badge>
								{!narrow && b.wrong !== undefined && <Badge tone="warning">{b.wrong}</Badge>}
							</Stack>
						</TableCell>
					</TableRow>
				))}
			</ResourceTable>
		</Stack>
	)
}
