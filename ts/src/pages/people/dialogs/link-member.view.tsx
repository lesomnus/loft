import { Alert, Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type LinkMemberViewProps = {
	/** Whose record it is. */
	name: string
	/** Each with the name of the record they are now, if they are one. */
	members: (Option & { record?: string })[]
	onSubmit: (member: string) => Promise<boolean>
	onClose: () => void
}

export default function LinkMemberView(props: LinkMemberViewProps): ReactNode {
	const [member, setMember] = useState('')
	const form = useDialogForm({ onSubmit: () => props.onSubmit(member), onClose: props.onClose })
	const was = props.members.find((m) => m.value === member)?.record
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>{props.name} — 구성원과 잇기</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<FormField label="구성원" required>
							<select value={member} onChange={(e) => setMember(e.target.value)} required autoFocus>
								<option value="">(고르세요)</option>
								{props.members.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						{was !== undefined && (
							<Alert tone="warning">
								지금은 {was}의 기록과 이어져 있습니다. 이 기록으로 옮기고, {was}의 기록은 로그인 없는 기록으로 남습니다. 필요 없는 기록이면 옮긴 뒤 개인정보 삭제로 지우세요.
							</Alert>
						)}
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						잇기
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
