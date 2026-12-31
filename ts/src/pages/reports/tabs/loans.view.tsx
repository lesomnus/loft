/**
 * What is out: each thing, who has it, and whether it is late.
 *
 * @module
 */

import { Badge, ResourceLink, ResourceTable, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'
import { figures } from '../figures.js'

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
	const narrow = useNarrow()
	return (
		<ResourceTable
			label="나가 있는 것"
			collapseAt={760}
			fillHeight={false}
			columns={[
				{ key: 'who', header: '받은 사람', width: 100, narrow: 'secondary' },
				{ key: 'kind', header: '구분', width: 60 },
				{ key: 'what', header: '무엇', width: 220, grow: true, narrow: 'primary' },
				figures('quantity', '수량', 64),
				{ key: 'issued', header: <Text style={{ paddingInlineStart: 16 }}>건넨 날</Text>, label: '건넨 날', width: 124 },
				{ key: 'due', header: '반납 기한', width: 172 },
				{ key: 'late', header: '연체', width: 70 },
				{ key: 'acknowledged', header: '인수 확인', width: 90 },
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
					<TableCell align="right">{narrow && r.quantity === '1' ? undefined : r.quantity}</TableCell>
					<TableCell>{narrow ? `${r.issued} 건넴` : <Text style={{ paddingInlineStart: 16 }}>{r.issued}</Text>}</TableCell>
					<TableCell>
						<Text color={r.late === undefined ? undefined : 'danger'}>{narrow ? r.due !== '-' && `${r.due}까지` : r.due}</Text>
					</TableCell>
					<TableCell>{r.late === undefined ? !narrow && '-' : <Badge tone="danger">{narrow ? `연체 ${r.late}` : r.late}</Badge>}</TableCell>
					<TableCell>{r.acknowledged ? !narrow && '확인' : <Badge tone="warning">{narrow ? '인수 확인 대기' : '대기'}</Badge>}</TableCell>
				</TableRow>
			))}
		</ResourceTable>
	)
}
