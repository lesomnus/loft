import { Badge, Button, DescriptionList, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, LinkButton, Stack, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useDialog } from '../../../app/hooks.js'
import type { Mark } from '../../../app/view.js'

export type OrderViewProps = {
	name: string
	state: Mark
	/** Nothing until it is read. */
	asset?: { id: string; tag: string; name: string }
	facts: { label: string; value: string }[]
	desc: string
	onClose: () => void
	/** Each not there once it is over, or for somebody who may not. */
	onCancel?: () => void
	onEdit?: () => void
	onDone?: () => void
}

export default function OrderView(props: OrderViewProps): ReactNode {
	const { dialog, close } = useDialog(props.onClose)
	return (
		<Dialog {...dialog}>
			<DialogHeader>
				<DialogTitle>{props.name}</DialogTitle>
			</DialogHeader>
			<DialogBody>
				<Stack gap="md">
					<DescriptionList
						columns={1}
						rows={[
							{ label: '상태', value: <Badge tone={props.state.tone}>{props.state.word}</Badge> },
							{
								label: '자산',
								value:
									props.asset === undefined ? (
										'-'
									) : (
										<LinkButton href={`/assets/${props.asset.id}`} variant="text">
											{props.asset.tag} {props.asset.name}
										</LinkButton>
									),
							},
							...props.facts,
						]}
					/>
					{props.desc !== '' && (
						<Text as="p" color="value" style={{ whiteSpace: 'pre-wrap' }}>
							{props.desc}
						</Text>
					)}
				</Stack>
			</DialogBody>
			<DialogFooter>
				<Button onClick={close}>닫기</Button>
				{props.onCancel !== undefined && (
					<Button danger onClick={props.onCancel}>
						취소
					</Button>
				)}
				{props.onEdit !== undefined && <Button onClick={props.onEdit}>수정</Button>}
				{props.onDone !== undefined && (
					<Button variant="solid" onClick={props.onDone}>
						완료
					</Button>
				)}
			</DialogFooter>
		</Dialog>
	)
}
