/**
 * Asks before something that cannot be taken back, or that has more to it than
 * its button says: `question` is what it does. What a button's own words
 * already say is Nox's ConfirmButton's.
 *
 * @module
 */

import { Button, Dialog, DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useDialogForm } from '../app/hooks.js'

export type ConfirmViewProps = {
	/** What is done, as the button that asked says it. */
	action: string
	question: string
	danger?: boolean
	/** Answers false for what did not work, which leaves the question. */
	onYes: () => Promise<boolean>
	onClose: () => void
}

export default function ConfirmView(props: ConfirmViewProps): ReactNode {
	const form = useDialogForm({ onSubmit: props.onYes, onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>{props.action}</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<DialogDescription>{props.question}</DialogDescription>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" danger={props.danger} loading={form.busy}>
						{props.action}
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
