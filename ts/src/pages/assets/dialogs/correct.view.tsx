import { Button, DateTimeField, Dialog, DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'

export type Correct = {
	/** It began at another time, or never happened. */
	how: 'from' | 'retract'
	from: string
	reason: string
}

export type CorrectViewProps = { what: string; since: string; from: string; onSubmit: (v: Correct) => Promise<boolean>; onClose: () => void }

export default function CorrectView(props: CorrectViewProps): ReactNode {
	const [v, setV] = useState<Correct>({ how: 'from', from: props.from, reason: '' })
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>기록 정정</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<DialogDescription>
							<strong>{props.what}</strong> ({props.since}부터)
						</DialogDescription>
						<FormField label="어떻게">
							<select value={v.how} onChange={(e) => setV({ ...v, how: e.target.value as Correct['how'] })}>
								<option value="from">실제 시점이 달랐다</option>
								<option value="retract">없었던 일이다 (취소)</option>
							</select>
						</FormField>
						{v.how === 'from' && (
							<DateTimeField label="실제 시점" required value={v.from} onValueChange={(value) => setV({ ...v, from: value })} />
						)}
						<FormField label="사유" required>
							<input value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} required />
						</FormField>
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						정정
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
