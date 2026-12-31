import { Button, CheckboxField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, GridItem, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

/** One attribute as it is written: `options` with commas between them. */
export type AttributeDraft = { key: string; label: string; type: string; unit: string; options: string; required: boolean }

export type TypeDraft = { name: string; kind: string; attributes: AttributeDraft[] }

export type TypeViewProps = {
	/** The one that is changed, or nothing for a new one. */
	was?: TypeDraft
	kinds: Option[]
	/** What an attribute's value may be. */
	forms: Option[]
	onSubmit: (v: TypeDraft) => Promise<boolean>
	onClose: () => void
}

const blank: AttributeDraft = { key: '', label: '', type: 'text', unit: '', options: '', required: false }

export default function TypeView(props: TypeViewProps): ReactNode {
	const { was } = props
	const [v, setV] = useState<TypeDraft>(was ?? { name: '', kind: 'item', attributes: [] })
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	const set = (at: number, x: Partial<AttributeDraft>) => setV({ ...v, attributes: v.attributes.map((a, i) => (i === at ? { ...a, ...x } : a)) })

	return (
		<Dialog {...form.dialog} width={720}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>{was === undefined ? '유형 추가' : `${was.name} 수정`}</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="lg">
						<Grid columns={2} gap="md" below={{ width: 380, columns: 1 }}>
							<FormField label="이름" required>
								<input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} required autoFocus />
							</FormField>
							<FormField label="종류">
								{/* One that is there keeps its kind: a change of it is not sent. */}
								<select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })} disabled={was !== undefined}>
									{props.kinds.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))}
								</select>
							</FormField>
						</Grid>
						{v.attributes.map((a, i) => (
							<Stack key={i} role="group" aria-label={`속성 ${i + 1}`} gap="sm" padding="md" radius="md" background="raised">
								<Grid columns={3} gap="sm" below={{ width: 460, columns: 2 }}>
									<FormField label="키">
										<input value={a.key} onChange={(e) => set(i, { key: e.target.value })} placeholder="ram" pattern="[^ .]+" />
									</FormField>
									<FormField label="표시 이름">
										<input value={a.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="메모리" />
									</FormField>
									<FormField label="형식">
										<select value={a.type} onChange={(e) => set(i, { type: e.target.value })}>
											{props.forms.map((o) => (
												<option key={o.value} value={o.value}>
													{o.label}
												</option>
											))}
										</select>
									</FormField>
									<FormField label="단위">
										<input value={a.unit} onChange={(e) => set(i, { unit: e.target.value })} />
									</FormField>
									<GridItem span={2}>
										<FormField label="선택지 (쉼표)">
											<input value={a.options} onChange={(e) => set(i, { options: e.target.value })} disabled={a.type !== 'enum'} />
										</FormField>
									</GridItem>
								</Grid>
								<Stack direction="row" align="center" justify="space-between">
									<CheckboxField label="필수" checked={a.required} onChange={(e) => set(i, { required: e.target.checked })} />
									<Button aria-label={`속성 ${i + 1} 빼기`} onClick={() => setV({ ...v, attributes: v.attributes.filter((_, j) => j !== i) })}>
										빼기
									</Button>
								</Stack>
							</Stack>
						))}
						<Stack direction="row">
							<Button variant="outline" onClick={() => setV({ ...v, attributes: [...v.attributes, blank] })}>+ 속성</Button>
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
