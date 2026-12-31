import { Button, DateTimeField, Dialog, DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type Assign = { role: string; party: string; at: string }

export type AssignViewProps = { parties: Option[]; onSubmit: (v: Assign) => Promise<boolean>; onClose: () => void }

export default function AssignView(props: AssignViewProps): ReactNode {
	const [v, setV] = useState<Assign>({ role: 'owner', party: '', at: '' })
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>소유·관리 담당</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<DialogDescription>사용자(보유자)는 지급·대여로 정해집니다. 여기서는 소유 부서와 관리 담당자를 정합니다.</DialogDescription>
						<FormField label="역할">
							<select value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}>
								<option value="owner">소유 (부서·팀)</option>
								<option value="manager">관리 담당</option>
							</select>
						</FormField>
						<FormField label="누구" hint="비우면 해제">
							<select value={v.party} onChange={(e) => setV({ ...v, party: e.target.value })}>
								<option value="">(해제)</option>
								{props.parties.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						<DateTimeField label="언제부터" hint="비우면 지금" value={v.at} onValueChange={(value) => setV({ ...v, at: value })} />
					</Stack>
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
