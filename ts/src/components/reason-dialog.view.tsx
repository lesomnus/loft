/**
 * Asks what a download is for (loft#136), and hands the answer to `onReason`.
 *
 * Nox's Dialog with one field in it, and of its own only because every page
 * something is downloaded from asks the same, in the same words, which the
 * access record keeps the answer of.
 *
 * @module
 */

import { Button, Dialog, DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../app/hooks.js'

export default function ReasonDialog(props: { title: string; onReason: (why: string) => Promise<boolean>; onClose: () => void }): ReactNode {
	const [why, setWhy] = useState('')
	const form = useDialogForm({ onSubmit: () => props.onReason(why.trim()), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>{props.title}</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<DialogDescription>개인정보가 담긴 파일입니다. 내려받는 이유는 누가 언제 내려받았는지와 함께 접속기록에 남습니다.</DialogDescription>
						<FormField label="내려받는 이유" hint="예: 10월 자산 실사">
							<input required value={why} onChange={(e) => setWhy(e.target.value)} autoFocus />
						</FormField>
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						내려받기
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
