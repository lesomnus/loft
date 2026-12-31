import { Button, CheckboxField, DateTimeField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, NumberField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type Edit = { name: string; desc: string; status: string; begins: string; ends: string; blocking: boolean; cost: string }

export type EditViewProps = {
	/** What it is now. */
	order: Edit
	statuses: Option[]
	/** What its cost is typed in, and the smallest of it. */
	unit: string
	step: number
	onSubmit: (v: Edit) => Promise<boolean>
	onClose: () => void
}

export default function EditView(props: EditViewProps): ReactNode {
	const [v, setV] = useState(props.order)
	const set = (x: Partial<Edit>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })

	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>작업 수정</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<FormField label="작업">
							<input value={v.name} onChange={(e) => set({ name: e.target.value })} />
						</FormField>
						<FormField label="상태" hint="수리를 '진행 중'으로 바꾸면 자산 상태가 수리중이 됩니다.">
							<select value={v.status} onChange={(e) => set({ status: e.target.value })}>
								{props.statuses.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						<Grid columns={2} gap="md" below={{ width: 400, columns: 1 }}>
							<DateTimeField label="시작" value={v.begins} onValueChange={(value) => set({ begins: value })} />
							<DateTimeField label="끝" value={v.ends} onValueChange={(value) => set({ ends: value })} />
						</Grid>
						<CheckboxField label="예약 막기" checked={v.blocking} onChange={(e) => set({ blocking: e.target.checked })} />
						<NumberField label={`비용 (${props.unit})`} min={0} step={props.step} value={v.cost} onValueChange={(value) => set({ cost: value })} />
						<FormField label="자세히">
							<textarea value={v.desc} onChange={(e) => set({ desc: e.target.value })} rows={3} />
						</FormField>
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
