/**
 * Who pays for the workspace, and what is the matter with it.
 *
 * What the payer is to do is said, and where they do it is not linked: that is
 * where a payer pays, which is not here (D81).
 *
 * @module
 */

import { Alert, Badge, DescriptionList, SettingSection, Skeleton, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded, Mark } from '../../../app/view.js'

export type PayerViewProps = {
	/** `known` is false while the billing service has not heard of who pays. */
	payer: Loaded<{
		known: boolean
		/** Who pays now, who does next, and who was asked, a line each. */
		facts: { label: string; value: string }[]
		/** Whether the payer's billing account can be collected from. */
		collection?: Mark
		/** What that asks of the payer. */
		asks?: string
		/** That nobody pays, and an invoice whose charge failed: what comes of it, and when. */
		troubles: string[]
	}>
}

export default function PayerView(props: PayerViewProps): ReactNode {
	const { data, error } = props.payer
	const rows = [...(data?.facts ?? []), ...(data?.collection === undefined ? [] : [{ label: '수금', value: <Badge tone={data.collection.tone}>{data.collection.word}</Badge> }])]
	return (
		<SettingSection title="결제 담당">
			{error !== undefined && <Alert tone="danger">{error}</Alert>}
			{data === undefined && error === undefined && <Skeleton variant="rect" height={96} />}
			{data !== undefined && !data.known && <Text color="muted">결제 서비스가 아직 이 워크스페이스의 결제 담당을 모릅니다. 잠시 뒤에 다시 보세요.</Text>}
			{data !== undefined && data.known && (
				<>
					{rows.length > 0 && <DescriptionList columns={1} rows={rows} />}
					{data.asks !== undefined && <Text as="p">결제 담당의 결제 계정: {data.asks}</Text>}
					{data.troubles.map((v, i) => (
						<Alert key={i} tone="warning" role="status">
							{v}
						</Alert>
					))}
				</>
			)}
		</SettingSection>
	)
}
