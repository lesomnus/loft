import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, GridItem, NumberField } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type ModelDraft = { maker: string; name: string; code: string; type: string; rackUnits: string }

export type ModelViewProps = {
	/** 모델 추가, or the one that is changed. */
	title: string
	was: ModelDraft
	types: Option[]
	onSubmit: (v: ModelDraft) => Promise<boolean>
	onClose: () => void
}

export default function ModelView(props: ModelViewProps): ReactNode {
	const [v, setV] = useState(props.was)
	const set = (x: Partial<ModelDraft>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>{props.title}</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Grid columns={2} gap="md" below={{ width: 380, columns: 1 }}>
						<FormField label="제조사">
							<input value={v.maker} onChange={(e) => set({ maker: e.target.value })} autoFocus />
						</FormField>
						<FormField label="모델명" required>
							<input value={v.name} onChange={(e) => set({ name: e.target.value })} required />
						</FormField>
						<FormField label="모델 코드">
							<input value={v.code} onChange={(e) => set({ code: e.target.value })} />
						</FormField>
						<FormField label="유형">
							<select value={v.type} onChange={(e) => set({ type: e.target.value })}>
								<option value="">유형 없음</option>
								{props.types.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						<GridItem span={2}>
							<NumberField label="랙 높이 (U)" hint="랙 장비만" min={0} value={v.rackUnits} onValueChange={(value) => set({ rackUnits: value })} />
						</GridItem>
					</Grid>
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
