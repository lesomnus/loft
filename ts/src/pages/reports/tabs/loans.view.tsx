/**
 * What is out: each thing, who has it, and whether it is late.
 *
 * @module
 */

import { Badge, ResourceLink, ResourceTable, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'


export type LoanRow = {
	id: string
	/** The custody it was handed over in. */
	href: string
	who: string
	/** 지급 or 대여. */
	kind: string
	tag: string
	what: string
	quantity: string
	issued: string
	due: string
	/** How late, as `3일`; nothing for what is not. */
	late?: string
	acknowledged: boolean
}

export type LoansViewProps = { rows: LoanRow[] }

export default function LoansView(props: LoansViewProps): ReactNode {
	return (
		<ResourceTable
			label="나가 있는 것"
			collapseAt={760}
			fillHeight={false}
			columns={[
				{ key: 'who', header: '받은 사람', width: 100, narrow: 'secondary' },
				{ key: 'kind', header: '구분', width: 60 },
				{ key: 'what', header: '무엇', width: 220, grow: true, narrow: 'primary' },
				{ key: 'quantity', header: '수량', width: 64, align: 'end', narrowEmpty: '1' },
				{ key: 'issued', header: '건넨 날', width: 124, narrowLabel: true },
				{ key: 'due', header: '반납 기한', width: 172, narrowLabel: true },
				{ key: 'late', header: '연체', width: 70, narrowLabel: true },
				{ key: 'acknowledged', header: '인수 확인', width: 90, narrowLabel: true, narrowEmpty: '확인' },
			]}
		>
			{props.rows.map((r) => (
				<TableRow key={r.id}>
					<TableCell>
						<ResourceLink plain href={r.href}>
							{r.who}
						</ResourceLink>
					</TableCell>
					<TableCell>{r.kind}</TableCell>
					<TableCell>
						{r.tag !== '' && <Text variant="mono">{r.tag}</Text>} {r.what}
					</TableCell>
					<TableCell>{r.quantity}</TableCell>
					<TableCell>{r.issued}</TableCell>
					<TableCell>
						<Text color={r.late === undefined ? undefined : 'danger'}>{r.due}</Text>
					</TableCell>
					<TableCell>{r.late === undefined ? '-' : <Badge tone="danger">{r.late}</Badge>}</TableCell>
					<TableCell>{r.acknowledged ? '확인' : <Badge tone="warning">대기</Badge>}</TableCell>
				</TableRow>
			))}
		</ResourceTable>
	)
}
