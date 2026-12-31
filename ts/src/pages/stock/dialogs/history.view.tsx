import { Button, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, ResourceTable, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useDialog, useNarrow } from '../../../app/hooks.js'
import type { Loaded } from '../../../app/view.js'

export type Movement = { id: string; when: string; what: string; /** With its sign. */ change: string; /** It took some out. */ out: boolean; balance: string }

export type HistoryViewProps = {
	name: string
	order: 'newest' | 'oldest'
	onOrder: (v: 'newest' | 'oldest') => void
	/** What is drawn is in the order before, until this one's is here. */
	busy?: boolean
	movements: Loaded<Movement[]>
	onClose: () => void
}

const end = (word: string) => (
	<Text as="div" align="end">
		{word}
	</Text>
)

export default function HistoryView(props: HistoryViewProps): ReactNode {
	const { movements } = props
	const { dialog, close } = useDialog(props.onClose)
	const narrow = useNarrow()
	return (
		<Dialog {...dialog}>
			<DialogHeader>
				<DialogTitle>{props.name} 내역</DialogTitle>
			</DialogHeader>
			<DialogBody aria-busy={props.busy}>
				<ResourceTable
					label={`${props.name} 내역`}
					query={movements}
					empty="아직 아무것도 없습니다."
					fillHeight={false}
					collapseAt={narrow ? 480 : 0}
					sort={{ key: 'when', direction: props.order === 'newest' ? 'descending' : 'ascending' }}
					onSortChange={(v) => props.onOrder(v.direction === 'ascending' ? 'oldest' : 'newest')}
					columns={[
						{ key: 'when', header: '언제', width: 160, grow: true, sortable: true, narrow: 'primary' },
						{ key: 'what', header: '무엇', width: 56, narrow: 'secondary' },
						{ key: 'change', header: end('변화'), width: 48, narrow: 'primary' },
						{ key: 'balance', header: end('남은 수량'), width: 72, narrow: 'secondary' },
					]}
				>
					{movements.data?.map((m) => (
						<TableRow key={m.id}>
							<TableCell>{m.when}</TableCell>
							<TableCell>{m.what}</TableCell>
							<TableCell align="right">
								<Text color={m.out ? 'danger' : 'success'}>{m.change}</Text>
							</TableCell>
							<TableCell align="right">{narrow ? `남은 수량 ${m.balance}` : m.balance}</TableCell>
						</TableRow>
					))}
				</ResourceTable>
			</DialogBody>
			<DialogFooter>
				<Button onClick={close}>닫기</Button>
			</DialogFooter>
		</Dialog>
	)
}
