import { Button, Dialog, DialogBody, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@lesomnus/nox'
import { useRef, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'

export type EraseViewProps = { tag: string; name: string; onSubmit: () => Promise<boolean>; onClose: () => void }

export default function EraseView(props: EraseViewProps): ReactNode {
	const form = useDialogForm({ onSubmit: props.onSubmit, onClose: props.onClose })
	const cancel = useRef<HTMLButtonElement>(null)
	return (
		<Dialog {...form.dialog} initialFocus={cancel}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>자산 삭제</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<DialogDescription>
						{props.tag} {props.name}을(를) 삭제합니다. 이력은 남지만 목록에서 사라집니다. 안에 든 것이 있으면 삭제할 수 없습니다.
					</DialogDescription>
				</DialogBody>
				<DialogFooter>
					<Button ref={cancel} onClick={form.close}>
						취소
					</Button>
					<Button type="submit" variant="solid" danger loading={form.busy}>
						삭제
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
