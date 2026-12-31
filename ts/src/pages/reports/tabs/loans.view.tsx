/**
 * What is out: each thing, who has it, and whether it is late.
 *
 * @module
 */

import { Badge, ResourceLink, ResourceTable, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { phoneRows, useNarrow } from '../../../app/hooks.js'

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

const end = (word: string) => (
	<Text as="div" align="end" style={{ paddingInlineEnd: 16 }}>
		{word}
	</Text>
)

export default function LoansView(props: LoansViewProps): ReactNode {
	const narrow = useNarrow()
	return (
		<ResourceTable
			label="나가 있는 것"
			collapseAt={760}
			fillHeight={false}
			style={narrow ? phoneRows : undefined}
			columns={[
				{ key: 'who', header: '받은 사람', width: 100, narrow: 'primary' },
				{ key: 'kind', header: '구분', width: 60 },
				{ key: 'what', header: '무엇', width: 220, grow: true, narrow: 'primary' },
				{ key: 'quantity', header: end('수량'), width: 84 },
				{ key: 'issued', header: '건넨 날', width: 110 },
				{ key: 'due', header: '반납 기한', width: 150 },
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
					<TableCell>{narrow ? r.quantity : end(r.quantity)}</TableCell>
					<TableCell>{narrow ? `${r.issued} 건넴` : r.issued}</TableCell>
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
