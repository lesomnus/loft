/**
 * One reservation, and what may be done with it.
 *
 * @module
 */

import { Alert, Badge, Box, Button, DescriptionList, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, List, ListItem, Stack, Text } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialog } from '../../../app/hooks.js'
import type { Loaded, Mark } from '../../../app/view.js'
import NotesView, { type Note } from '../notes.view.js'

/** What happened, and why in the words of whoever asked. */
export type Said = { id: string; what: string; why?: string }

export type HistoryLine = {
	id: string
	when: string
	/** By whom. */
	who: string
	/** The change to a kit or a pool it booked that did this to it, which it is said under. */
	cause?: string
	said: Said[]
}

/** Does it, and answers false for what did not work, which leaves the dialog. */
export type Doing = () => Promise<boolean>

export type EntryViewProps = {
	name: string
	state: Mark
	when: string
	what: string
	who: string
	repeat?: string
	/** Until when a hold is held. */
	held?: string
	notes: Note[]
	/** Why it is not said yes to. */
	unusable?: string
	/** Newest first; not there for somebody who may not read it. */
	history?: Loaded<HistoryLine[]>
	/** Each not there where it may not be done, or not now. */
	onConfirm?: Doing
	onApprove?: Doing
	onReject?: Doing
	onCheckIn?: Doing
	/** Opens the hand-over. */
	onPickup?: () => void
	onComplete?: Doing
	onCancel?: Doing
	/** This one and every one after it. */
	onCancelSeries?: Doing
	onClose: () => void
}

export default function EntryView(props: EntryViewProps): ReactNode {
	const { history } = props
	const { dialog, close } = useDialog(props.onClose)
	const [doing, setDoing] = useState<string>()

	const button = (label: string, f: Doing | undefined, look: { variant?: 'solid'; danger?: boolean } = {}) =>
		f !== undefined && (
			<Button
				{...look}
				loading={doing === label}
				disabled={doing !== undefined && doing !== label}
				onClick={() => {
					setDoing(label)
					void f()
						.then((ok) => {
							if (ok) close()
						})
						.finally(() => setDoing(undefined))
				}}
			>
				{label}
			</Button>
		)
	const said = (s: Said) => `${s.what}${s.why === undefined ? '' : ` — ${s.why}`}`

	return (
		<Dialog {...dialog}>
			<DialogHeader>
				<DialogTitle>{props.name}</DialogTitle>
				<Box shrink={0}>
					<Badge tone={props.state.tone}>{props.state.word}</Badge>
				</Box>
			</DialogHeader>
			<DialogBody>
				<Stack gap="md">
					<DescriptionList
						columns={1}
						rows={[
							{ label: '언제', value: props.when },
							{ label: '무엇', value: props.what },
							{ label: '누구', value: props.who },
							...(props.repeat === undefined ? [] : [{ label: '반복', value: props.repeat }]),
						]}
					/>
					{props.held !== undefined && (
						<Alert tone="warning" role="note">
							{props.held}까지 확정하지 않으면 풀립니다.
						</Alert>
					)}
					<NotesView notes={props.notes} />
					{props.unusable !== undefined && (
						<Alert tone="danger" role="note">
							{props.unusable}
						</Alert>
					)}
					{history !== undefined && (
						<Stack gap="xs">
							<Text as="h3" variant="subheading">
								이력
							</Text>
							<List size="compact" dividers aria-label="이력" query={history} empty="남은 기록이 없습니다.">
								{history.data?.map((h) => (
									<ListItem
										key={h.id}
										truncate={false}
										title={h.cause ?? h.said.map(said).join(' ')}
										description={
											<Stack gap="xs">
												{h.cause !== undefined && (
													<List size="compact">
														{h.said.map((s) => (
															<ListItem key={s.id} truncate={false} title={said(s)} />
														))}
													</List>
												)}
												<Text>{[h.when, h.who].filter((v) => v !== '').join(' · ')}</Text>
											</Stack>
										}
									/>
								))}
							</List>
						</Stack>
					)}
				</Stack>
			</DialogBody>
			<DialogFooter>
				<Button onClick={close}>닫기</Button>
				{button('취소', props.onCancel, { danger: true })}
				{button('이후 반복 모두 취소', props.onCancelSeries, { danger: true })}
				{button('일찍 끝내기', props.onComplete)}
				{button('거절', props.onReject)}
				{button('확정', props.onConfirm, { variant: 'solid' })}
				{button('승인', props.onApprove, { variant: 'solid' })}
				{button('체크인', props.onCheckIn, { variant: 'solid' })}
				{props.onPickup !== undefined && (
					<Button variant="solid" disabled={doing !== undefined} onClick={props.onPickup}>
						수령 처리 (대여)
					</Button>
				)}
			</DialogFooter>
		</Dialog>
	)
}
