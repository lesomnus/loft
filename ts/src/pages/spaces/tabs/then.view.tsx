import { Alert, DateTimeField, EmptyState, Icon, Section, SectionHeading, Skeleton, Stack, Text, Tree } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded } from '../../../app/view.js'

export type ThenRow = {
	id: string
	tag: string
	name: string
	space: boolean
	/** Which of the others it was in; none at the top. */
	parent?: string
	/** How it was there, who had it, and what was wrong with it. */
	note: string
}

export type ThenViewProps = {
	/** The moment, as a field writes it. */
	at: string
	onAt: (v: string) => void
	/** Until when what is read was recorded by; empty for all of it. */
	known: string
	onKnown: (v: string) => void
	/** What is drawn is of the moment before, until this one's is here. */
	busy?: boolean
	/** What was there; what one thing held is in the order it is drawn. */
	rows: Loaded<ThenRow[]>
}

export default function ThenView(props: ThenViewProps): ReactNode {
	const { rows } = props
	return (
		<Section aria-busy={props.busy}>
			<SectionHeading title="그때의 모습" />
			<Stack gap="md">
				<Text variant="caption" as="p">
					'시점'에 무엇이 어디에 있었는지 보여 줍니다. '기록 기준'을 정하면 그때까지 기록된 것만으로 봅니다 — 그때 시스템이 무엇을 알고 있었는지입니다.
				</Text>
				<Stack direction="row" wrap gap="md">
					<DateTimeField label="시점" width={260} value={props.at} onValueChange={props.onAt} />
					<DateTimeField label="기록 기준" width={280} hint="그 시점 이후에 늦게 기록된 일을 빼고 봅니다" value={props.known} onValueChange={props.onKnown} />
				</Stack>
				{rows.error !== undefined && <Alert tone="danger">{rows.error}</Alert>}
				{rows.data === undefined && rows.error === undefined && <Skeleton variant="rect" height={320} />}
				{rows.data?.length === 0 && <EmptyState size="compact" titleAs="p" title="그때는 아무것도 없었습니다." role="status" />}
				{rows.data !== undefined && rows.data.length > 0 && (
					<Tree
						aria-label="그때의 모습"
						size="compact"
						defaultExpanded="all"
						items={rows.data.map((s) => ({
							id: s.id,
							parentId: s.parent,
							href: `/assets/${s.id}`,
							leading: <Icon name={s.space ? 'place' : 'asset'} color="muted" />,
							title: `${s.tag} ${s.name}`,
							trailing: <Text variant="caption">{s.note}</Text>,
						}))}
					/>
				)}
			</Stack>
		</Section>
	)
}
