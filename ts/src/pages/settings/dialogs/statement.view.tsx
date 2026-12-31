import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, EmptyState, Stack, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useDialog } from '../../../app/hooks.js'
import LinesView, { type Line } from '../tabs/lines.view.js'

export type StatementViewProps = { period: string; lines: Line[]; total: string; closed: string; onClose: () => void }

export default function StatementView(props: StatementViewProps): ReactNode {
	const { dialog, close } = useDialog(props.onClose)
	return (
		<Dialog {...dialog} width={760}>
			<DialogHeader>
				<DialogTitle>명세서 · {props.period}</DialogTitle>
			</DialogHeader>
			<DialogBody>
				<Stack gap="md">
					{props.lines.length === 0 ? <EmptyState size="compact" titleAs="p" title="잰 것이 없었습니다." /> : <LinesView lines={props.lines} />}
					<Text as="p">
						합계 <Text weight="semibold">{props.total}</Text> · {props.closed}에 닫음
					</Text>
				</Stack>
			</DialogBody>
			<DialogFooter>
				<Button onClick={close}>닫기</Button>
			</DialogFooter>
		</Dialog>
	)
}
