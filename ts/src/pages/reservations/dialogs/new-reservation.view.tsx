import { Alert, Button, CheckboxField, DateTimeField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, GridItem, Text } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type NewReservation = {
	resource: string
	name: string
	/** As a `datetime-local` field writes them. */
	from: string
	to: string
	repeat: string
	/** Whom it is for; empty for whoever makes it. */
	party: string
	/** Held for a while, to be confirmed later. */
	hold: boolean
	/** Made over what is there already, for a reason. */
	override: boolean
	reason: string
}

export type NewReservationViewProps = {
	/** Each with how it is booked, and, for one out of use, the word for that. */
	resources: (Option & { rules?: string; gone?: string })[]
	repeats: Option[]
	/** Not there for somebody who books for nobody else. */
	parties?: Option[]
	/** Whether they may book over what is there. */
	overrides: boolean
	draft: Pick<NewReservation, 'resource' | 'from' | 'to'>
	onSubmit: (v: NewReservation) => Promise<boolean>
	onClose: () => void
}

export default function NewReservationView(props: NewReservationViewProps): ReactNode {
	const [v, setV] = useState<NewReservation>({ name: '', repeat: '', party: '', hold: false, override: false, reason: '', ...props.draft })
	const set = (x: Partial<NewReservation>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	const chosen = props.resources.find((o) => o.value === v.resource)

	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>예약</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Grid columns={2} gap="md" below={{ width: 380, columns: 1 }}>
						<GridItem span={2}>
							<FormField label="무엇을" required>
								<select value={v.resource} onChange={(e) => set({ resource: e.target.value })} required>
									<option value="">선택</option>
									{props.resources.map((o) => (
										<option key={o.value} value={o.value}>
											{o.gone === undefined ? o.label : `${o.label} · ${o.gone}`}
										</option>
									))}
								</select>
							</FormField>
						</GridItem>
						{chosen?.gone !== undefined && (
							<GridItem span={2}>
								<Alert tone="warning" role="note" aria-label="쓸 수 없는 자산">
									{chosen.gone} 상태라 새로 예약할 수 없습니다.
								</Alert>
							</GridItem>
						)}
						{chosen?.rules !== undefined && (
							<GridItem span={2}>
								<Text as="p" variant="caption">
									{chosen.rules}
								</Text>
							</GridItem>
						)}
						<GridItem span={2}>
							<FormField label="제목">
								<input value={v.name} onChange={(e) => set({ name: e.target.value })} placeholder="예: 주간 회의" />
							</FormField>
						</GridItem>
						<DateTimeField label="시작" required step={1800} value={v.from} onValueChange={(value) => set({ from: value })} />
						<DateTimeField label="끝" required step={1800} value={v.to} onValueChange={(value) => set({ to: value })} />
						<FormField label="반복">
							<select value={v.repeat} onChange={(e) => set({ repeat: e.target.value })}>
								{props.repeats.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						{props.parties !== undefined && (
							<FormField label="누구를 위해" hint="비우면 나">
								<select value={v.party} onChange={(e) => set({ party: e.target.value })}>
									<option value="">(나)</option>
									{props.parties.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))}
								</select>
							</FormField>
						)}
						<GridItem span={2}>
							<CheckboxField label="10분간 임시로 잡아 두고 나중에 확정" checked={v.hold} onChange={(e) => set({ hold: e.target.checked })} />
						</GridItem>
						{props.overrides && (
							<GridItem span={2}>
								<CheckboxField label="겹쳐도 예약 (관리자 강제, 사유 필요)" checked={v.override} onChange={(e) => set({ override: e.target.checked })} />
							</GridItem>
						)}
						{v.override && (
							<GridItem span={2}>
								<FormField label="사유" required>
									<input value={v.reason} onChange={(e) => set({ reason: e.target.value })} required />
								</FormField>
							</GridItem>
						)}
					</Grid>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						{v.hold ? '임시로 잡기' : '예약'}
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
