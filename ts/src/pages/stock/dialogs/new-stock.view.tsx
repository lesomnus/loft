import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, GridItem, NumberField } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type NewStock = { model: string; space: string; name: string; quantity: string; threshold: string; unit: string }

export type NewStockViewProps = { models: Option[]; spaces: Option[]; onSubmit: (v: NewStock) => Promise<boolean>; onClose: () => void }

export default function NewStockView(props: NewStockViewProps): ReactNode {
	const [v, setV] = useState<NewStock>({ model: '', space: '', name: '', quantity: '0', threshold: '0', unit: '개' })
	const set = (x: Partial<NewStock>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>재고 품목</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Grid columns={2} gap="md" below={{ width: 380, columns: 1 }}>
						<GridItem span={2}>
							<FormField label="모델" required hint="없으면 설정 › 모델에서 먼저 만드세요">
								<select value={v.model} onChange={(e) => set({ model: e.target.value })} required>
									<option value="">선택</option>
									{props.models.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))}
								</select>
							</FormField>
						</GridItem>
						<GridItem span={2}>
							<FormField label="보관 장소" required>
								<select value={v.space} onChange={(e) => set({ space: e.target.value })} required>
									<option value="">공간 선택</option>
									{props.spaces.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))}
								</select>
							</FormField>
						</GridItem>
						<FormField label="이름" hint="비우면 모델 이름">
							<input value={v.name} onChange={(e) => set({ name: e.target.value })} />
						</FormField>
						<FormField label="단위">
							<input value={v.unit} onChange={(e) => set({ unit: e.target.value })} />
						</FormField>
						<NumberField label="지금 수량" min={0} value={v.quantity} onValueChange={(value) => set({ quantity: value })} />
						<NumberField label="부족 기준" min={0} value={v.threshold} onValueChange={(value) => set({ threshold: value })} />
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
