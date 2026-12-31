import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, Grid, NumberField, SearchChoice, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { AssetSearch } from '../../../app/view.js'

export type Install = { asset: string; from: string; to: string }

export type InstallViewProps = { unit: number; search: AssetSearch; onSubmit: (v: Install) => Promise<boolean>; onClose: () => void }

export default function InstallView(props: InstallViewProps): ReactNode {
	const [v, setV] = useState<Install>({ asset: '', from: String(props.unit), to: String(props.unit) })
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>U{props.unit}에 설치</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<SearchChoice label="장비" placeholder="장비를 찾으세요" value={v.asset} onChange={(asset) => setV({ ...v, asset })} required {...props.search} />
						<Grid columns={2} gap="md">
							<NumberField label="아래 U" min={1} value={v.from} onValueChange={(value) => setV({ ...v, from: value })} />
							<NumberField label="위 U" min={1} value={v.to} onValueChange={(value) => setV({ ...v, to: value })} />
						</Grid>
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy} disabled={v.asset === ''}>
						설치
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
