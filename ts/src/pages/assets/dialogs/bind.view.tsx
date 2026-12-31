import { Button, Dialog, DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'

export type BindViewProps = { onSubmit: (code: string) => Promise<boolean>; onClose: () => void }

export default function BindView(props: BindViewProps): ReactNode {
	const [code, setCode] = useState('')
	const form = useDialogForm({ onSubmit: () => props.onSubmit(code), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>라벨 연결</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<DialogDescription>미리 인쇄해 둔 빈 라벨을 이 자산에 붙일 때 씁니다. 라벨의 QR을 스캔하거나 주소를 붙여 넣으세요.</DialogDescription>
						<FormField label="라벨 주소 또는 코드">
							<input value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
						</FormField>
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						연결
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
