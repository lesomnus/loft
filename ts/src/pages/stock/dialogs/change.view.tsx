import { Button, Dialog, DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, NumberField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type ChangeMode = 'receive' | 'consume' | 'adjust' | 'transfer' | 'convert'

export type StockChange = { quantity: string; reason: string; /** Where it is moved to. */ to: string; /** What the tags of the assets made of it begin with. */ prefix: string }

export type ChangeViewProps = {
	mode: ChangeMode
	name: string
	/** How many there are, with the unit. */
	left: string
	spaces: Option[]
	onSubmit: (v: StockChange) => Promise<boolean>
	onClose: () => void
}

const titles: Record<ChangeMode, string> = {
	receive: '입고',
	consume: '사용',
	adjust: '수량 조정',
	transfer: '다른 곳으로 이동',
	convert: '자산으로 전환',
}

export default function ChangeView(props: ChangeViewProps): ReactNode {
	const { mode } = props
	const [v, setV] = useState<StockChange>({ quantity: mode === 'adjust' ? '' : '1', reason: '', to: '', prefix: '' })
	const set = (x: Partial<StockChange>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>
						{props.name} — {titles[mode]}
					</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<DialogDescription>지금 {props.left}</DialogDescription>
						<NumberField
							label={mode === 'adjust' ? '늘리거나 줄일 수량 (예: -2)' : '수량'}
							min={mode === 'adjust' ? undefined : 1}
							value={v.quantity}
							onValueChange={(value) => set({ quantity: value })}
							required
							autoFocus
						/>
						{mode === 'transfer' && (
							<FormField label="어디로">
								<select value={v.to} onChange={(e) => set({ to: e.target.value })} required>
									<option value="">공간 선택</option>
									{props.spaces.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))}
								</select>
							</FormField>
						)}
						{mode === 'convert' ? (
							<FormField label="태그 앞부분" hint="예: MS → MS-001, MS-002 …  비우면 자동">
								<input value={v.prefix} onChange={(e) => set({ prefix: e.target.value })} />
							</FormField>
						) : (
							<FormField label="사유">
								<input value={v.reason} onChange={(e) => set({ reason: e.target.value })} placeholder={mode === 'adjust' ? '실사 결과 등' : ''} />
							</FormField>
						)}
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						{titles[mode]}
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
