import { Button, CheckboxField, DateTimeField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, NumberField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type Return = {
	/** What comes back. */
	lines: { id: string; quantity: string; condition: string }[]
	to: string
	at: string
}

export type ReturnViewProps = {
	/** What is still out: `counted` is some of a stock, of which `left` are. */
	lines: { id: string; name: string; left: number; counted: boolean }[]
	conditions: Option[]
	spaces: Option[]
	onSubmit: (v: Return) => Promise<boolean>
	onClose: () => void
}

type Pick = { on: boolean; quantity: string; condition: string }

export default function ReturnView(props: ReturnViewProps): ReactNode {
	// What is out as the dialog opens is what it offers, all of it ticked.
	const [picks, setPicks] = useState<Record<string, Pick>>(() => Object.fromEntries(props.lines.map((l) => [l.id, { on: true, quantity: String(l.left), condition: '' }])))
	const [to, setTo] = useState('')
	const [at, setAt] = useState('')
	const back = props.lines.flatMap((l) => {
		const p = picks[l.id]
		return p?.on ? [{ id: l.id, quantity: p.quantity, condition: p.condition }] : []
	})
	const form = useDialogForm({ onSubmit: () => props.onSubmit({ lines: back, to, at }), onClose: props.onClose })

	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>반납 받기</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						{props.lines.map((l) => {
							const p = picks[l.id] ?? { on: false, quantity: '0', condition: '' }
							const set = (v: Partial<Pick>) => setPicks((was) => ({ ...was, [l.id]: { ...p, ...v } }))
							return (
								<Grid key={l.id} role="group" aria-label={l.name} columns={['1fr', 150]} gap="sm" align="center" below={{ width: 340, columns: 1 }}>
									<CheckboxField label={l.name} checked={p.on} onChange={(e) => set({ on: e.target.checked })} />
									{l.counted ? (
										<NumberField label="수량" min={1} max={l.left} value={p.quantity} disabled={!p.on} onValueChange={(value) => set({ quantity: value })} />
									) : (
										<FormField label="컨디션">
											<select value={p.condition} disabled={!p.on} onChange={(e) => set({ condition: e.target.value })}>
												<option value="">상태 그대로</option>
												{props.conditions.map((o) => (
													<option key={o.value} value={o.value}>
														{o.label}
													</option>
												))}
											</select>
										</FormField>
									)}
								</Grid>
							)
						})}
						<FormField label="둘 곳" hint="비우면 원래 자리">
							<select value={to} onChange={(e) => setTo(e.target.value)}>
								<option value="">(그대로)</option>
								{props.spaces.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						<DateTimeField label="반납 시각" hint="비우면 지금" value={at} onValueChange={setAt} />
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy} disabled={back.length === 0}>
						반납
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
