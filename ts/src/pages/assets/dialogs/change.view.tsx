import { Button, CheckboxField, DateTimeField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, GridItem, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'
import { AttributeFields, type Attribute } from '../../../components/attribute-fields.js'

export type Change = {
	name: string
	tag: string
	status: string
	condition: string
	serial: string
	desc: string
	attributes: Record<string, string>
	at: string
	reason: string
	/** Which of what it is a member of it stays in, going out of use. */
	kept: string[]
}

export type ChangeViewProps = {
	/** What it is now. */
	asset: Pick<Change, 'name' | 'tag' | 'status' | 'condition' | 'serial' | 'desc' | 'attributes'>
	statuses: Option[]
	/** The statuses that are out of use. */
	outOfUse: readonly string[]
	conditions: Option[]
	attributes: Attribute[]
	/** The kits and groups it is a member of. */
	memberOf: { id: string; name: string; required: boolean }[]
	onSubmit: (v: Change) => Promise<boolean>
	onClose: () => void
}

export default function ChangeView(props: ChangeViewProps): ReactNode {
	const [v, setV] = useState<Change>({ ...props.asset, at: '', reason: '', kept: [] })
	const set = (x: Partial<Change>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	// Going out of use, it is offered to leave what it is a member of.
	const goes = v.status !== props.asset.status && props.outOfUse.includes(v.status)

	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>정보·상태 변경</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Grid columns={2} gap="md" below={{ width: 380, columns: 1 }}>
						<GridItem span={2}>
							<FormField label="이름" required>
								<input value={v.name} onChange={(e) => set({ name: e.target.value })} required />
							</FormField>
						</GridItem>
						<FormField label="태그" required>
							<input value={v.tag} onChange={(e) => set({ tag: e.target.value })} required />
						</FormField>
						<FormField label="시리얼">
							<input value={v.serial} onChange={(e) => set({ serial: e.target.value })} />
						</FormField>
						<FormField label="상태">
							<select value={v.status} onChange={(e) => set({ status: e.target.value })}>
								{props.statuses.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						<FormField label="컨디션">
							<select value={v.condition} onChange={(e) => set({ condition: e.target.value })}>
								{props.conditions.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						{goes && props.memberOf.length > 0 && (
							<GridItem span={2}>
								<FormField label="속한 키트·그룹" hint="분실·불용·폐기여도 구성에서는 빠지지 않습니다. 빼면 그 키트의 예약이 더는 이 자산을 잡지 않습니다">
									<Stack gap="xs">
										{props.memberOf.map((m) => (
											<CheckboxField
												key={m.id}
												label={`${m.name}에서 빼기${m.required ? ' (필수 구성품)' : ''}`}
												checked={!v.kept.includes(m.id)}
												onChange={(e) => set({ kept: e.target.checked ? v.kept.filter((k) => k !== m.id) : [...v.kept, m.id] })}
											/>
										))}
									</Stack>
								</FormField>
							</GridItem>
						)}
						<AttributeFields attributes={props.attributes} value={v.attributes} onChange={(attributes) => set({ attributes })} />
						<GridItem span={2}>
							<FormField label="설명">
								<textarea value={v.desc} onChange={(e) => set({ desc: e.target.value })} rows={2} />
							</FormField>
						</GridItem>
						<DateTimeField label="언제부터" hint="비우면 지금" value={v.at} onValueChange={(value) => set({ at: value })} />
						<FormField label="사유">
							<input value={v.reason} onChange={(e) => set({ reason: e.target.value })} />
						</FormField>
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
