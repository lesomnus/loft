import { Button, CheckboxField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

export type Resolve = {
	how: string
	reason: string
	/** Which of what it is a member of it stays in, being lost. */
	kept: string[]
}

export type ResolveViewProps = {
	/** What was found: which asset, or a label nothing is known of. */
	what: string
	/** What can be done about it, what is most likely first. */
	hows: Option[]
	/** The kits and groups it is a member of, which it is offered to leave where it is `lost`. */
	memberOf: { id: string; name: string; required: boolean }[]
	onSubmit: (v: Resolve) => Promise<boolean>
	onClose: () => void
}

export default function ResolveView(props: ResolveViewProps): ReactNode {
	const [v, setV] = useState<Resolve>({ how: props.hows[0]?.value ?? '', reason: '', kept: [] })
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>실사 결과 처리</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<FormField label="처리" hint={props.what}>
							<select value={v.how} onChange={(e) => setV({ ...v, how: e.target.value })}>
								{props.hows.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						{v.how === 'lost' && props.memberOf.length > 0 && (
							<FormField label="속한 키트·그룹" hint="분실·불용·폐기여도 구성에서는 빠지지 않습니다. 빼면 그 키트의 예약이 더는 이 자산을 잡지 않습니다">
								<Stack gap="xs">
									{props.memberOf.map((m) => (
										<CheckboxField
											key={m.id}
											label={`${m.name}에서 빼기${m.required ? ' (필수 구성품)' : ''}`}
											checked={!v.kept.includes(m.id)}
											onChange={(e) => setV({ ...v, kept: e.target.checked ? v.kept.filter((k) => k !== m.id) : [...v.kept, m.id] })}
										/>
									))}
								</Stack>
							</FormField>
						)}
						<FormField label="사유">
							<input value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} />
						</FormField>
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						처리
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
