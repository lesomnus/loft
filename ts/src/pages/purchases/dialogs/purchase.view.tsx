import {
	Alert,
	Badge,
	Button,
	DescriptionList,
	Dialog,
	DialogBody,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	Skeleton,
	Stack,
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useDialog } from '../../../app/hooks.js'
import type { Loaded, Mark } from '../../../app/view.js'

export type PurchaseViewProps = {
	name: string
	state: Mark
	facts: { label: string; value: string }[]
	lines: Loaded<{ id: string; what: string; quantity: string; cost: string; /** 자산 or 재고. */ as: string; /** How many came. */ received: string }[]>
	/** Not there once it came, nor for somebody who may not; called once this is off the screen. */
	onReceive?: () => void
	onClose: () => void
}

export default function PurchaseView(props: PurchaseViewProps): ReactNode {
	const { lines, onReceive } = props
	const { dialog, close, closeTo } = useDialog(props.onClose)
	return (
		<Dialog {...dialog} width={600}>
			<DialogHeader>
				<DialogTitle>{props.name}</DialogTitle>
			</DialogHeader>
			<DialogBody>
				<Stack gap="lg">
					<DescriptionList columns={2} collapseAt={300} rows={[{ label: '상태', value: <Badge tone={props.state.tone}>{props.state.word}</Badge> }, ...props.facts]} />
					{lines.error !== undefined && <Alert tone="danger">{lines.error}</Alert>}
					{lines.data === undefined && lines.error === undefined && <Skeleton variant="rect" height={96} />}
					{lines.data !== undefined && (
						<Table aria-label="주문한 것" stickyHeader={false} style={{ whiteSpace: 'nowrap' }}>
							<TableHeader>
								<TableRow>
									<TableHead>품목</TableHead>
									<TableHead align="right">수량</TableHead>
									<TableHead align="right">단가</TableHead>
									<TableHead>형태</TableHead>
									<TableHead align="right">입고</TableHead>
								</TableRow>
							</TableHeader>
							<TableBody>
								{lines.data.map((l) => (
									<TableRow key={l.id}>
										<TableCell style={{ whiteSpace: 'normal' }}>{l.what}</TableCell>
										<TableCell align="right">{l.quantity}</TableCell>
										<TableCell align="right">{l.cost}</TableCell>
										<TableCell>{l.as}</TableCell>
										<TableCell align="right">{l.received}</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					)}
				</Stack>
			</DialogBody>
			<DialogFooter>
				<Button onClick={close}>닫기</Button>
				{onReceive !== undefined && (
					<Button variant="solid" onClick={() => closeTo(onReceive)}>
						입고 처리
					</Button>
				)}
			</DialogFooter>
		</Dialog>
	)
}
