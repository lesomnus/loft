import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { Option } from '../../../app/view.js'

/** Where it came, and what the tags of the assets made of it begin with. */
export type Receive = { into: string; prefix: string }

export type ReceiveViewProps = { spaces: Option[]; onSubmit: (v: Receive) => Promise<boolean>; onClose: () => void }

export default function ReceiveView(props: ReceiveViewProps): ReactNode {
	const [v, setV] = useState<Receive>({ into: '', prefix: '' })
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>입고</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<FormField label="받은 곳" required>
							<select value={v.into} onChange={(e) => setV({ ...v, into: e.target.value })} required autoFocus>
								<option value="">공간 선택</option>
								{props.spaces.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						<FormField label="태그 앞부분" hint="예: MN → MN-001 … 비우면 자동">
							<input value={v.prefix} onChange={(e) => setV({ ...v, prefix: e.target.value })} />
						</FormField>
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						입고
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
