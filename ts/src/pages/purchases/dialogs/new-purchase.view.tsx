import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, GridItem, NumberField, Stack, Text } from '@lesomnus/nox'
import { useRef, useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type PurchaseLine = { model: string; desc: string; quantity: string; unitCost: string; receiveAs: string }

export type NewPurchase = { name: string; reference: string; vendor: string; lines: PurchaseLine[] }

export type NewPurchaseViewProps = {
	vendors: Option[]
	models: Option[]
	/** What amounts are typed in: its name, and the least there is of it. */
	unit: string
	step: number
	/** What the lines come to, as a person reads it. */
	total: (lines: PurchaseLine[]) => string
	onSubmit: (v: NewPurchase) => Promise<boolean>
	onClose: () => void
}

const none: PurchaseLine = { model: '', desc: '', quantity: '1', unitCost: '0', receiveAs: 'asset' }

export default function NewPurchaseView(props: NewPurchaseViewProps): ReactNode {
	const [v, setV] = useState<NewPurchase>({ name: '', reference: '', vendor: '', lines: [none] })
	const set = (x: Partial<NewPurchase>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	const more = useRef<HTMLButtonElement>(null)
	return (
		<Dialog {...form.dialog} width={720}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>구매 등록</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="lg">
						<Grid columns={3} gap="md" below={{ width: 480, columns: 1 }}>
							<FormField label="이름">
								<input value={v.name} onChange={(e) => set({ name: e.target.value })} placeholder="비우면 날짜" />
							</FormField>
							<FormField label="주문 번호">
								<input value={v.reference} onChange={(e) => set({ reference: e.target.value })} />
							</FormField>
							<FormField label="업체">
								<select value={v.vendor} onChange={(e) => set({ vendor: e.target.value })}>
									<option value="">(없음)</option>
									{props.vendors.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))}
								</select>
							</FormField>
						</Grid>
						{v.lines.map((l, i) => {
							const change = (x: Partial<PurchaseLine>) => set({ lines: v.lines.map((was, j) => (j === i ? { ...was, ...x } : was)) })
							return (
								<Grid key={i} role="group" aria-label={`${i + 1}번째 줄`} columns={4} gap="md" align="end" padding="md" radius="lg" border="line" below={{ width: 480, columns: 2 }}>
									<GridItem span={2}>
										<FormField label="모델">
											<select value={l.model} onChange={(e) => change({ model: e.target.value })}>
												<option value="">(없음)</option>
												{props.models.map((o) => (
													<option key={o.value} value={o.value}>
														{o.label}
													</option>
												))}
											</select>
										</FormField>
									</GridItem>
									<GridItem span={2}>
										<FormField label="설명">
											<input value={l.desc} onChange={(e) => change({ desc: e.target.value })} />
										</FormField>
									</GridItem>
									<NumberField label="수량" min={1} value={l.quantity} onValueChange={(value) => change({ quantity: value })} />
									<NumberField label={`단가 (${props.unit})`} min={0} step={props.step} value={l.unitCost} onValueChange={(value) => change({ unitCost: value })} />
									<FormField label="입고 형태">
										<select value={l.receiveAs} onChange={(e) => change({ receiveAs: e.target.value })}>
											<option value="asset">자산 (하나씩)</option>
											<option value="stock">재고 (수량)</option>
										</select>
									</FormField>
									<Button
										variant="outline"
										aria-label={`${i + 1}번째 줄 빼기`}
										onClick={() => {
											set({ lines: v.lines.filter((_, j) => j !== i) })
											more.current?.focus()
										}}
									>
										빼기
									</Button>
								</Grid>
							)
						})}
						<Stack direction="row" wrap align="center" justify="space-between" gap="sm">
							<Button variant="outline" ref={more} onClick={() => set({ lines: [...v.lines, none] })}>
								+ 줄 추가
							</Button>
							<Text color="value">합계 {props.total(v.lines)}</Text>
						</Stack>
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
