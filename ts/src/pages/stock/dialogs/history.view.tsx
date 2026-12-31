import {
	Alert,
	Button,
	Dialog,
	DialogBody,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	EmptyState,
	SegmentedControl,
	Skeleton,
	Stack,
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
	Text,
} from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useDialog } from '../../../app/hooks.js'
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

export default function HistoryView(props: HistoryViewProps): ReactNode {
	const { movements } = props
	const { dialog, close } = useDialog(props.onClose)
	return (
		<Dialog {...dialog}>
			<DialogHeader>
				<DialogTitle>{props.name} 내역</DialogTitle>
			</DialogHeader>
			<DialogBody aria-busy={props.busy}>
				<Stack gap="md">
					<SegmentedControl
						label="순서"
						value={props.order}
						options={[
							{ value: 'newest', label: '최신순' },
							{ value: 'oldest', label: '오래된순' },
						]}
						onChange={(v) => props.onOrder(v === 'oldest' ? 'oldest' : 'newest')}
					/>
					{movements.error !== undefined && <Alert tone="danger">{movements.error}</Alert>}
					{movements.data === undefined && movements.error === undefined && <Skeleton variant="rect" height={160} />}
					{movements.data?.length === 0 && <EmptyState size="compact" titleAs="p" title="아직 아무것도 없습니다." />}
					{movements.data !== undefined && movements.data.length > 0 && (
						<Table aria-label={`${props.name} 내역`} stickyHeader={false}>
							<TableHeader>
								<TableRow>
									<TableHead>언제</TableHead>
									<TableHead>무엇</TableHead>
									<TableHead align="right">변화</TableHead>
									<TableHead align="right">남은 수량</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{movements.data.map((m) => (
									<TableRow key={m.id}>
										<TableCell>{m.when}</TableCell>
										<TableCell>{m.what}</TableCell>
										<TableCell align="right">
											<Text color={m.out ? 'danger' : 'success'}>{m.change}</Text>
										</TableCell>
										<TableCell align="right">{m.balance}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}
				</Stack>
			</DialogBody>
			<DialogFooter>
				<Button onClick={close}>닫기</Button>
			</DialogFooter>
		</Dialog>
	)
}
