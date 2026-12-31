import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, NumberField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type Finish = { cost: string; condition: string; reason: string }

export type FinishViewProps = {
	/** It is done, or it is called off. */
	how: 'done' | 'cancel'
	/** What it is to cost, so far. */
	cost: string
	unit: string
	step: number
	conditions: Option[]
	onSubmit: (v: Finish) => Promise<boolean>
	onClose: () => void
}

export default function FinishView(props: FinishViewProps): ReactNode {
	const [v, setV] = useState<Finish>({ cost: props.cost, condition: '', reason: '' })
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	const done = props.how === 'done'

	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>{done ? '작업 완료' : '작업 취소'}</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						{done && (
							<NumberField label={`최종 비용 (${props.unit})`} min={0} step={props.step} value={v.cost} onValueChange={(value) => setV({ ...v, cost: value })} />
						)}
						{done && (
							<FormField label="작업 후 컨디션">
								<select value={v.condition} onChange={(e) => setV({ ...v, condition: e.target.value })}>
									<option value="">바꾸지 않음</option>
									{props.conditions.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))}
								</select>
							</FormField>
						)}
						<FormField label="메모">
							<input value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} />
						</FormField>
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" danger={!done} loading={form.busy}>
						{done ? '완료' : '작업 취소'}
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
