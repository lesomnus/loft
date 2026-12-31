import { Button, CheckboxField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, SearchChoice, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { AssetSearch } from '../../../app/view.js'

export type Relate = { target: string; kind: string; required: boolean; end: boolean }

export type RelateViewProps = { search: AssetSearch; onSubmit: (v: Relate) => Promise<boolean>; onClose: () => void }

export default function RelateView(props: RelateViewProps): ReactNode {
	const [v, setV] = useState<Relate>({ target: '', kind: 'member_of', required: true, end: false })
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>키트·그룹 연결</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<SearchChoice label="대상" placeholder="키트나 그룹을 찾으세요" value={v.target} onChange={(target) => setV({ ...v, target })} required {...props.search} />
						<FormField label="관계">
							<select value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })}>
								<option value="member_of">구성품 / 소속 (키트, 풀)</option>
								<option value="connected_to">연결됨 (케이블, 도킹)</option>
							</select>
						</FormField>
						{v.kind === 'member_of' && (
							<CheckboxField label="필수 구성품 (키트를 예약하면 함께 잡힘)" checked={v.required} onChange={(e) => setV({ ...v, required: e.target.checked })} />
						)}
						<CheckboxField label="연결 끊기" checked={v.end} onChange={(e) => setV({ ...v, end: e.target.checked })} />
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy} disabled={v.target === ''}>
						저장
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
