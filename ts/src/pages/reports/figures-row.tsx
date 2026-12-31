/**
 * A row of a report on a phone, where there are no columns to say what each
 * number is: the two or three that matter in a line, and all of them in words
 * once they are asked for.
 *
 * NOX-GAP(Disclosure): a button that says whether it is open stands for one.
 *
 * @module
 */

import { Button, DescriptionList, ListItem, Stack, Text } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

export type FiguresRowProps = {
	title: ReactNode
	/** What tells it from the others: its tag, where it is. */
	about?: string
	/** The figures that matter, as `예약 3`. */
	said: string[]
	all: { label: string; value: string }[]
	href?: string
	/** What the button that shows them all is of, for whoever does not see the row. */
	name: string
}

export function FiguresRow(props: FiguresRowProps): ReactNode {
	const [open, setOpen] = useState(false)
	return (
		<ListItem
			href={props.href}
			truncate={false}
			title={props.title}
			description={
				<Stack gap="xs">
					{props.about !== undefined && props.about !== '' && <Text>{props.about}</Text>}
					{!open && props.said.length > 0 && <Text>{props.said.join(' · ')}</Text>}
					{open && <DescriptionList columns={2} rows={props.all.map((v) => ({ label: v.label, value: <Text size="md">{v.value}</Text> }))} />}
				</Stack>
			}
			actions={
				<Button aria-expanded={open} aria-label={`${props.name} ${open ? '접기' : '자세히'}`} onClick={() => setOpen(!open)}>
					{open ? '접기' : '자세히'}
				</Button>
			}
		/>
	)
}
