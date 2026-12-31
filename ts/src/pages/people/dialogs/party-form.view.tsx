import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, GridItem } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type PartyForm = { name: string; /** The team or the organization it is in; empty for none. */ parent: string; email: string; phone: string; code: string; desc: string }

export type PartyFormViewProps = {
	title: string
	kind: string
	/** What it is now, or nothing yet. */
	party: PartyForm
	teams: Option[]
	onSubmit: (v: PartyForm) => Promise<boolean>
	onClose: () => void
}

export default function PartyFormView(props: PartyFormViewProps): ReactNode {
	const { kind } = props
	const [v, setV] = useState(props.party)
	const set = (x: Partial<PartyForm>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>{props.title}</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Grid columns={2} gap="md" below={{ width: 380, columns: 1 }}>
						<GridItem span={2}>
							<FormField label="이름" required>
								<input value={v.name} onChange={(e) => set({ name: e.target.value })} required autoFocus />
							</FormField>
						</GridItem>
						{kind !== 'vendor' && (
							<GridItem span={2}>
								<FormField label={kind === 'person' ? '소속 팀' : '상위 조직'}>
									<select value={v.parent} onChange={(e) => set({ parent: e.target.value })}>
										<option value="">(없음)</option>
										{props.teams.map((o) => (
											<option key={o.value} value={o.value}>
												{o.label}
											</option>
										))}
									</select>
								</FormField>
							</GridItem>
						)}
						<GridItem span={2}>
							<FormField label="이메일" hint={kind === 'person' ? 'roster에서 이 주소를 확인한 구성원과 이어집니다' : undefined}>
								<input type="email" value={v.email} onChange={(e) => set({ email: e.target.value })} />
							</FormField>
						</GridItem>
						<FormField label="전화">
							<input value={v.phone} onChange={(e) => set({ phone: e.target.value })} />
						</FormField>
						{kind === 'person' && (
							<FormField label="사번">
								<input value={v.code} onChange={(e) => set({ code: e.target.value })} />
							</FormField>
						)}
						<GridItem span={2}>
							<FormField label="메모">
								<input value={v.desc} onChange={(e) => set({ desc: e.target.value })} />
							</FormField>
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
