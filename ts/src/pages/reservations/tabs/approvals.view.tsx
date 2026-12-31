/**
 * The requests that wait for whoever is here to decide them, each with what
 * stands in its way.
 *
 * @module
 */

import { Alert, Button, List, ListItem, Section, SectionHeading, Stack, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'
import type { Loaded } from '../../../app/view.js'
import NotesView, { type Note } from '../notes.view.js'

export type Request = {
	id: string
	name: string
	when: string
	what: string
	who: string
	notes: Note[]
	/** Why it is not approved, for one that may only be turned down. */
	unusable?: string
}

export type ApprovalsViewProps = {
	requests: Loaded<Request[]>
	onOpen: (id: string) => void
	onApprove: (id: string) => Promise<void>
	onReject: (id: string) => Promise<void>
}

export default function ApprovalsView(props: ApprovalsViewProps): ReactNode {
	const narrow = useNarrow()
	const { requests } = props
	const decide = (r: Request) => (
		<>
			<Button variant="outline" onClick={() => props.onReject(r.id)}>거절</Button>
			{r.unusable === undefined && (
				<Button variant="solid" onClick={() => props.onApprove(r.id)}>
					승인
				</Button>
			)}
		</>
	)
	return (
		<Section>
			<SectionHeading title="승인 대기" />
			<List dividers aria-label="승인 대기" query={requests} empty="대기 중인 요청이 없습니다.">
				{requests.data?.map((r) => (
					<ListItem
						key={r.id}
						onClick={() => props.onOpen(r.id)}
						truncate={false}
						title={r.name}
						description={
							// The buttons are in here and no `actions`, which stand in the middle of however much is said.
							<Stack direction={narrow ? 'column' : 'row'} gap={narrow ? 'sm' : 'lg'} align={narrow ? 'stretch' : 'start'}>
								<Stack gap="sm" grow={1} minWidth={0}>
									<Text>{[r.when, r.what, r.who].filter(Boolean).join(' · ')}</Text>
									<NotesView notes={r.notes} />
									{r.unusable !== undefined && (
										<Alert tone="danger" role="note">
											{r.unusable}
										</Alert>
									)}
								</Stack>
								<Stack direction="row" gap="sm" shrink={0}>
									{decide(r)}
								</Stack>
							</Stack>
						}
					/>
				))}
			</List>
		</Section>
	)
}
