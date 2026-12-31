import { Button, DateField, DateTimeField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, GridItem } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'
import { AttributeFields, type Attribute } from '../../../components/attribute-fields.js'

export type NewAsset = {
	kind: string
	name: string
	tag: string
	type: string
	model: string
	serial: string
	to: string
	acquired: string
	since: string
	desc: string
	attributes: Record<string, string>
}

export type NewAssetViewProps = {
	kinds: Option[]
	/** Each with the kind an asset of it is and the fields it declares. */
	types: (Option & { kind: string; attributes: Attribute[] })[]
	models: (Option & { type: string })[]
	spaces: Option[]
	onSubmit: (v: NewAsset) => Promise<boolean>
	onClose: () => void
}

const blank: NewAsset = { kind: 'item', name: '', tag: '', type: '', model: '', serial: '', to: '', acquired: '', since: '', desc: '', attributes: {} }

export default function NewAssetView(props: NewAssetViewProps): ReactNode {
	const [v, setV] = useState(blank)
	const set = (x: Partial<NewAsset>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	const type = props.types.find((t) => t.value === v.type)

	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>자산 등록</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Grid columns={2} gap="md" below={{ width: 380, columns: 1 }}>
						<GridItem span={2}>
							<FormField label="이름" required>
								<input value={v.name} onChange={(e) => set({ name: e.target.value })} required autoFocus />
							</FormField>
						</GridItem>
						<FormField label="종류">
							<select value={v.kind} onChange={(e) => set({ kind: e.target.value })}>
								{props.kinds.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						<FormField label="유형">
							<select value={v.type} onChange={(e) => set({ type: e.target.value, kind: props.types.find((t) => t.value === e.target.value)?.kind ?? v.kind })}>
								<option value="">유형 없음</option>
								{props.types.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						<FormField label="태그" hint="비우면 자동으로 매깁니다">
							<input value={v.tag} onChange={(e) => set({ tag: e.target.value })} placeholder="예: NB-101" />
						</FormField>
						<FormField label="위치">
							<select value={v.to} onChange={(e) => set({ to: e.target.value })}>
								<option value="">(최상위 / 위치 없음)</option>
								{props.spaces.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						{v.kind === 'item' && (
							<FormField label="모델">
								<select value={v.model} onChange={(e) => set({ model: e.target.value })}>
									<option value="">모델 없음</option>
									{props.models
										.filter((o) => v.type === '' || o.type === v.type)
										.map((o) => (
											<option key={o.value} value={o.value}>
												{o.label}
											</option>
										))}
								</select>
							</FormField>
						)}
						{v.kind === 'item' && (
							<FormField label="시리얼">
								<input value={v.serial} onChange={(e) => set({ serial: e.target.value })} />
							</FormField>
						)}
						<DateField label="취득일" value={v.acquired} onValueChange={(value) => set({ acquired: value })} />
						<DateTimeField label="기준 시각" hint="이 자산이 이 상태였던 시점. 비우면 지금" value={v.since} onValueChange={(value) => set({ since: value })} />
						<AttributeFields attributes={type?.attributes ?? []} value={v.attributes} onChange={(attributes) => set({ attributes })} />
						<GridItem span={2}>
							<FormField label="설명">
								<textarea value={v.desc} onChange={(e) => set({ desc: e.target.value })} rows={2} />
							</FormField>
						</GridItem>
					</Grid>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						등록
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
