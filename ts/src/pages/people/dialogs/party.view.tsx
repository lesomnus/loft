import { Badge, Button, DescriptionList, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, List, ListItem, Stack, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useDialog } from '../../../app/hooks.js'
import type { Loaded, Mark } from '../../../app/view.js'

export type PartyViewProps = {
	name: string
	facts: { label: string; value: string }[]
	/** What they have; not there for a company. */
	holds?: Loaded<{ id: string; tag: string; name: string; state: Mark }[]>
	onClose: () => void
	/** Each not there where it cannot be done, or not by who is signed in, and called once this is off the screen. */
	onEdit?: () => void
	onForget?: () => void
	onLink?: () => void
	onUnlink?: () => void
}

export default function PartyView(props: PartyViewProps): ReactNode {
	const { holds, onEdit, onForget, onLink, onUnlink } = props
	const { dialog, close, closeTo } = useDialog(props.onClose)
	return (
		<Dialog {...dialog}>
			<DialogHeader>
				<DialogTitle>{props.name}</DialogTitle>
			</DialogHeader>
			<DialogBody>
				<Stack gap="lg">
					<DescriptionList columns={2} collapseAt={360} rows={props.facts} />
					{holds !== undefined && (
						<Stack gap="sm">
							<Text as="h3" variant="subheading">
								가지고 있는 자산
							</Text>
							<List dividers size="compact" aria-label="가지고 있는 자산" query={holds} empty="없습니다.">
								{holds.data?.map((a) => (
									<ListItem key={a.id} href={`/assets/${a.id}`} title={`${a.tag} ${a.name}`} trailing={<Badge tone={a.state.tone}>{a.state.word}</Badge>} />
								))}
							</List>
						</Stack>
					)}
				</Stack>
			</DialogBody>
			<DialogFooter>
				<Button onClick={close}>닫기</Button>
				{onForget !== undefined && (
					<Button danger onClick={() => closeTo(onForget)}>
						개인정보 삭제
					</Button>
				)}
				{onUnlink !== undefined && <Button onClick={() => closeTo(onUnlink)}>구성원 연결 끊기</Button>}
				{onLink !== undefined && <Button onClick={() => closeTo(onLink)}>구성원과 잇기</Button>}
				{onEdit !== undefined && <Button onClick={() => closeTo(onEdit)}>수정</Button>}
			</DialogFooter>
		</Dialog>
	)
}
