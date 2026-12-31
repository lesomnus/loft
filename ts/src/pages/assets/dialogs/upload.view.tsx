import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FileField } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'

export type UploadViewProps = { onSubmit: (file: File) => Promise<boolean>; onClose: () => void }

export default function UploadView(props: UploadViewProps): ReactNode {
	const [file, setFile] = useState<File>()
	const form = useDialogForm({ onSubmit: async () => file !== undefined && props.onSubmit(file), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>첨부 올리기</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<FileField label="파일 (20MB까지)" accept="image/*,application/pdf,.xlsx,.docx,.txt,.zip" capture="environment" onFilesChange={([file]) => setFile(file)} required />
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						올리기
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
