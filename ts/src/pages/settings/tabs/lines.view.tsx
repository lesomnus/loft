/**
 * The lines of a billing period: what each thing measured was used, what of it
 * was free, what a pool took, and what it comes to. In the estimate of this
 * period, and in the statement of one that closed.
 *
 * @module
 */

import { ResourceTable, TableCell, TableRow, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'

export type Line = {
	id: string
	/** 활성 자산. */
	what: string
	/** The period it puts right, for a correction. */
	corrects?: string
	/** Each a quantity in its unit, or `-` where it is not priced by it. */
	used: string
	free: string
	pooled: string
	paid: string
	amount: string
}

export type LinesViewProps = { lines: Line[] }

const end = (word: string) => (
	<Text as="div" align="end">
		{word}
	</Text>
)

export default function LinesView(props: LinesViewProps): ReactNode {
	const narrow = useNarrow()
	// On a phone each says what it is, and one that is none is left out.
	const said = (name: string, v: string) => (narrow ? v !== '-' && `${name} ${v}` : v)
	const named = (l: Line): string => (l.corrects === undefined ? l.what : `${l.what} (정정: ${l.corrects})`)
	return (
		<>
			<ResourceTable
				label="항목"
				collapseAt={700}
				fillHeight={false}
				columns={[
					{ key: 'what', header: '항목', width: 180, grow: true, narrow: 'primary' },
					{ key: 'used', header: end('사용량'), width: 100 },
					{ key: 'free', header: end('무료'), width: 100 },
					{ key: 'pooled', header: end('사용량 크레딧'), width: 110 },
					{ key: 'paid', header: end('유료'), width: 100 },
					{ key: 'amount', header: end('금액'), width: 110, narrow: 'primary' },
				]}
			>
				{props.lines.map((l) => (
					<TableRow key={l.id}>
						<TableCell>{named(l)}</TableCell>
						<TableCell align="right">{said('사용량', l.used)}</TableCell>
						<TableCell align="right">{said('무료', l.free)}</TableCell>
						<TableCell align="right">{said('사용량 크레딧', l.pooled)}</TableCell>
						<TableCell align="right">{said('유료', l.paid)}</TableCell>
						<TableCell align="right">{l.amount}</TableCell>
					</TableRow>
				))}
			</ResourceTable>
			<Text variant="caption" as="p">
				무료는 가격의 무료량에 프로모션 무료량을 더한 것입니다. 무료를 넘은 양은 사용량 크레딧에서 먼저 빼고, 남은 유료에 단가를 곱합니다. 수량은 소수점 아래 첫째 자리까지 반올림했고(0보다 크지만 0.1에 못
				미치면 0.1 미만), 줄의 금액은 통화의 가장 작은 단위 아래를 버렸습니다. 합계는 결제 서비스가 정확히 더한 뒤 한 번 버린 것이라 줄의 금액을 더한 것과 조금 다를 수 있습니다.
			</Text>
		</>
	)
}
