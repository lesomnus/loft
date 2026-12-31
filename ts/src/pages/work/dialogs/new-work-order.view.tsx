import {
	Button,
	CheckboxField,
	DateTimeField,
	Dialog,
	DialogBody,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	FormField,
	Grid,
	GridItem,
	NumberField,
	SearchChoice,
	Stack,
} from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { AssetSearch, Option } from '../../../app/view.js'

export type NewWorkOrder = {
	asset: string
	kind: string
	name: string
	desc: string
	begins: string
	ends: string
	/** Its time takes no bookings. */
	blocking: boolean
	/** How many days after it is done it comes again. */
	every: string
	vendor: string
	cost: string
}

export type NewWorkOrderViewProps = {
	/** Whoever is signed in decides work, and does not only report a fault. */
	decides: boolean
	/** What it was opened on, or empty. */
	asset: string
	search: AssetSearch
	kinds: Option[]
	vendors: Option[]
	/** What a cost is typed in, and the smallest of it. */
	unit: string
	step: number
	onSubmit: (v: NewWorkOrder) => Promise<boolean>
	onClose: () => void
}

export default function NewWorkOrderView(props: NewWorkOrderViewProps): ReactNode {
	const [v, setV] = useState<NewWorkOrder>({ asset: props.asset, kind: 'repair', name: '', desc: '', begins: '', ends: '', blocking: false, every: '', vendor: '', cost: '' })
	const set = (x: Partial<NewWorkOrder>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	const { decides } = props

	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>{decides ? '작업 등록' : '고장 신고'}</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<SearchChoice label="자산" placeholder="태그, 이름, 시리얼로 찾기" value={v.asset} onChange={(asset) => set({ asset })} required {...props.search} />
						{decides && (
							<FormField label="구분">
								<select value={v.kind} onChange={(e) => set({ kind: e.target.value })}>
									{props.kinds.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))}
								</select>
							</FormField>
						)}
						<FormField label={decides ? '작업' : '증상'} required>
							<input value={v.name} onChange={(e) => set({ name: e.target.value })} required placeholder={decides ? '예: 배터리 교체' : '예: 전원이 켜지지 않음'} />
						</FormField>
						<FormField label="자세히">
							<textarea value={v.desc} onChange={(e) => set({ desc: e.target.value })} rows={3} />
						</FormField>
						{decides && (
							<Grid columns={2} gap="md" below={{ width: 400, columns: 1 }}>
								<DateTimeField label="시작" value={v.begins} onValueChange={(value) => set({ begins: value })} />
								<DateTimeField label="끝" value={v.ends} onValueChange={(value) => set({ ends: value })} />
								<GridItem span={2}>
									<CheckboxField label="이 시간 동안 예약 막기" checked={v.blocking} onChange={(e) => set({ blocking: e.target.checked })} />
								</GridItem>
								<GridItem span={2}>
									<NumberField label="반복 (일)" hint="정기 점검: 끝내면 다음 회차가 열립니다" min={0} value={v.every} onValueChange={(value) => set({ every: value })} />
								</GridItem>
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
								<NumberField label={`예상 비용 (${props.unit})`} min={0} step={props.step} value={v.cost} onValueChange={(value) => set({ cost: value })} />
							</Grid>
						)}
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy} disabled={v.asset === ''}>
						{decides ? '등록' : '신고'}
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
