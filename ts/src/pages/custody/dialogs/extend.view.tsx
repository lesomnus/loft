import { Button, DateTimeField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'

export type ExtendViewProps = { onSubmit: (due: string) => Promise<boolean>; onClose: () => void }

export default function ExtendView(props: ExtendViewProps): ReactNode {
	const [due, setDue] = useState('')
	const form = useDialogForm({ onSubmit: () => props.onSubmit(due), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>반납 기한 연장</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<DateTimeField label="새 기한" required value={due} onValueChange={setDue} />
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						저장
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
