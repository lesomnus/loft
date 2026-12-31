import { Button, CheckboxField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type NewCount = { scope: string; name: string; selfService: boolean }

export type NewCountViewProps = { spaces: Option[]; onSubmit: (v: NewCount) => Promise<boolean>; onClose: () => void }

export default function NewCountView(props: NewCountViewProps): ReactNode {
	const [v, setV] = useState<NewCount>({ scope: '', name: '', selfService: false })
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>실사 시작</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<FormField label="범위 (공간)" required>
							<select value={v.scope} onChange={(e) => setV({ ...v, scope: e.target.value })} required>
								<option value="">공간 선택</option>
								{props.spaces.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						<FormField label="이름" hint="비우면 공간과 날짜">
							<input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
						</FormField>
						<CheckboxField label="자가 실사 — 구성원 누구나 자기 자리에서 스캔" checked={v.selfService} onChange={(e) => setV({ ...v, selfService: e.target.checked })} />
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						시작
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
