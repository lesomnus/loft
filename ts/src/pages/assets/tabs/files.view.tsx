import { Button, Icon, List, ListItem, Section, SectionHeading, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded } from '../../../app/view.js'

export type FilesViewProps = {
	files: Loaded<{ id: string; name: string; size: string; when: string }[]>
	onOpen: (id: string) => void
	onUpload: () => void
}

export default function FilesView(props: FilesViewProps): ReactNode {
	const { files } = props
	return (
		<Section>
			<SectionHeading title="첨부" actions={<Button variant="outline" onClick={props.onUpload}>+ 올리기</Button>} />
			<List dividers query={files} empty="사진, 영수증, 보증서를 올려 두세요.">
				{files.data?.map((f) => (
					<ListItem
						key={f.id}
						onClick={() => props.onOpen(f.id)}
						leading={
							<Text color="muted">
								<Icon name="file" />
							</Text>
						}
						title={f.name}
						metadata={`${f.size} · ${f.when}`}
					/>
				))}
			</List>
		</Section>
	)
}
