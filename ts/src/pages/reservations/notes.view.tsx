/**
 * What stands between a reservation and what it booked, each kind of it by
 * itself: said wherever the reservation is acted on -- in its dialog, among
 * the requests, and at its pickup.
 *
 * @module
 */

import { Alert, ButtonAnchor, List, ListItem, Stack, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type Note = {
	title: string
	/** What it is about, one by one; `href` is the hand-over it is out by. */
	items: { id: string; text: string; href?: string }[]
	/** What comes of it, and what to do. */
	more: string[]
}

export type NotesViewProps = { notes: Note[] }

export default function NotesView(props: NotesViewProps): ReactNode {
	if (props.notes.length === 0) return null
	return (
		<Stack gap="sm">
			{props.notes.map((n) => (
				<Alert key={n.title} tone="warning" role="note" aria-label={n.title} title={n.title}>
					<Stack gap="xs">
						<List size="compact">
							{n.items.map((v) => (
								<ListItem
									key={v.id}
									truncate={false}
									title={v.text}
									actions={
										v.href !== undefined && (
											<ButtonAnchor size="compact" href={v.href}>
												건넨 기록
											</ButtonAnchor>
										)
									}
								/>
							))}
						</List>
						{n.more.map((m) => (
							<Text key={m} as="p" variant="caption">
								{m}
							</Text>
						))}
					</Stack>
				</Alert>
			))}
		</Stack>
	)
}
