/**
 * What the workspace used this period, and what that would come to: what it
 * was given beyond what its prices include, its lines, and the estimate.
 *
 * @module
 */

import { Alert, EmptyState, List, ListItem, Section, SectionHeading, Skeleton, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded } from '../../../app/view.js'
import LinesView, { type Line } from './lines.view.js'

export type Usage = {
	/** The days it covers, and the moment it is of. */
	period: string
	asOf: string
	/** Each allowance and each pool, in a sentence; `out` says this period would use up what is left. */
	gifts: { id: string; text: string; out: boolean }[]
	lines: Line[]
	/** Not there while there are no prices. */
	total?: string
	/** What is left of the workspace's credit, which an invoice takes first. */
	credit?: string
}

export type UsageViewProps = {
	/** `data` is null for a workspace nothing is said of. */
	usage: Loaded<Usage | null>
}

export default function UsageView(props: UsageViewProps): ReactNode {
	const { data: u, error } = props.usage
	return (
		<Section>
			<SectionHeading title="이번 기간 사용량과 예상 금액" />
			{error !== undefined && <Alert tone="danger">{error}</Alert>}
			{u === undefined && error === undefined && <Skeleton variant="rect" height={200} />}
			{u === null && <EmptyState size="compact" titleAs="p" title="아직 아무것도 없습니다." />}
			{u != null && (
				<>
					<Text variant="caption" as="p">
						{u.period} · {u.asOf} 기준. 기간이 끝나면 결제 서비스가 확정합니다.
					</Text>
					{u.gifts.length > 0 && (
						<List aria-label="받은 것">
							{u.gifts.map((g) => (
								<ListItem
									key={g.id}
									truncate={false}
									title={
										<>
											{g.text}
											{g.out && <Text weight="semibold"> 이번 기간에 남은 것을 다 쓸 것 같습니다.</Text>}
										</>
									}
								/>
							))}
						</List>
					)}
					{u.lines.length === 0 ? <EmptyState size="compact" titleAs="p" title="아직 잰 것이 없습니다." /> : <LinesView lines={u.lines} />}
					{u.total === undefined ? (
						<Alert tone="warning" role="note">
							아직 가격이 정해지지 않아 금액이 없습니다.
						</Alert>
					) : (
						<Text as="p" variant="subheading">
							예상 합계 {u.total}
						</Text>
					)}
					{u.credit !== undefined && (
						<Text as="p">크레딧에서 먼저 냅니다. 청구서를 확정할 때 이 워크스페이스에 남은 크레딧 {u.credit}에서 먼저 빼고, 예상 합계는 그 전의 금액입니다.</Text>
					)}
				</>
			)}
		</Section>
	)
}
