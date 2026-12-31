/**
 * One asset: what it is and where, what can be done with it, and beside that
 * a tab for its history and for each thing it has.
 *
 * @module
 */

import {
	Actions,
	Alert,
	Badge,
	Breadcrumb,
	Breadcrumbs,
	DescriptionList,
	DetailPage,
	Grid,
	LinkButton,
	PageHeader,
	Section,
	SectionHeading,
	Stack,
	Tabs,
	Text,
} from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Mark, Tone } from '../../app/view.js'

/** What is known of it, a line each. `href` is where the value leads. */
export type Fact = { label: string; value: string; href?: string; code?: boolean }

export type AssetViewProps = {
	tag: string
	name: string
	/** 물품, 공간, 키트 or 그룹. */
	kind: string
	states: Mark[]
	/** Its type and its model. */
	what?: string
	facts: Fact[]
	desc: string
	/** What an asset like it has besides: that its warranty runs out. */
	notes?: { text: string; tone: Tone }[]
	/** The labels' sheet, with this one on it. */
	print: string
	tabs: { id: string; label: string }[]
	tab: string
	onTab: (id: string) => void
	/** The tab that is open. */
	children?: ReactNode
	/** What can be done with it: each not there where it cannot, or not by who is signed in. */
	onAcknowledge?: () => void
	onMove?: () => void
	onChange?: () => void
	onCustody?: () => void
	onWork: () => void
	/** What a work order is to who is signed in: 작업 등록 or 고장 신고. */
	workLabel: string
	book?: string
	onAssign?: () => void
	onRelate?: () => void
	onBookable?: () => void
	onBind?: () => void
	onErase?: () => void
}

export default function AssetView(props: AssetViewProps): ReactNode {
	return (
		<DetailPage scrollbarLabel="자산 스크롤">
			<Stack gap="md" paddingTop="md">
				<PageHeader
					breadcrumb={
						<Breadcrumbs aria-label="위치">
							<Breadcrumb href="/assets">자산</Breadcrumb>
						</Breadcrumbs>
					}
					title={
						<>
							<code>{props.tag}</code> {props.name}
						</>
					}
					metadata={
						<>
							<Badge>{props.kind}</Badge>
							{props.states.map((s) => (
								<Badge key={s.word} tone={s.tone}>
									{s.word}
								</Badge>
							))}
							{props.what !== undefined && <Text color="muted">{props.what}</Text>}
						</>
					}
					actions={
						<Actions
							menuLabel="자산 더 보기"
							items={[
								...(props.onAcknowledge === undefined ? [] : [{ label: '인수 확인', variant: 'solid' as const, onClick: props.onAcknowledge }]),
								...(props.onMove === undefined ? [] : [{ label: '이동', onClick: props.onMove }]),
								...(props.onCustody === undefined ? [] : [{ label: '지급·대여', onClick: props.onCustody }]),
								...(props.onChange === undefined ? [] : [{ label: '정보·상태 변경', onClick: props.onChange }]),
								{ label: props.workLabel, onClick: props.onWork },
								...(props.book === undefined ? [] : [{ label: '예약', variant: 'solid' as const, href: props.book }]),
							]}
						/>
					}
				/>
				<Grid columns={['2fr', '3fr']} gap="md" align="start" below={{ width: 860, columns: 1 }}>
					<Section>
						<SectionHeading
							title="정보"
							actions={
								<Actions
									menuLabel="정보 더 보기"
									items={[
										{ label: '라벨 인쇄', href: props.print },
										// What is done to it once in a while.
										...(props.onAssign === undefined ? [] : [{ label: '소유·관리 담당', menu: true, onClick: props.onAssign }]),
										...(props.onRelate === undefined ? [] : [{ label: '키트·그룹 연결', menu: true, onClick: props.onRelate }]),
										...(props.onBookable === undefined ? [] : [{ label: '예약 가능하게', menu: true, onClick: props.onBookable }]),
										...(props.onBind === undefined ? [] : [{ label: '라벨 연결', menu: true, onClick: props.onBind }]),
										...(props.onErase === undefined ? [] : [{ label: '삭제', menu: true, danger: true, onClick: props.onErase }]),
									]}
								/>
							}
						/>
						<Stack gap="lg">
							<DescriptionList
								columns={2}
								collapseAt={300}
								rows={props.facts.map((f) => ({
									label: f.label,
									mono: f.code,
									value:
										f.href === undefined ? (
											f.value
										) : (
											<LinkButton variant="text" href={f.href}>
												{f.value}
											</LinkButton>
										),
								}))}
							/>
							{props.desc !== '' && (
								<Text as="p" color="value" style={{ whiteSpace: 'pre-wrap' }}>
									{props.desc}
								</Text>
							)}
							{props.notes?.map((n) => (
								<Alert key={n.text} tone={n.tone === 'neutral' ? 'info' : n.tone} role="note">
									{n.text}
								</Alert>
							))}
						</Stack>
					</Section>

					<Stack gap="sm">
						<Tabs items={props.tabs} value={props.tab} onValueChange={props.onTab} prefix="asset" panelId="asset-panel" aria-label="자산에 딸린 것" />
						<Stack role="tabpanel" id="asset-panel" aria-labelledby={`asset-${props.tabs.findIndex((t) => t.id === props.tab)}`}>
							{props.children}
						</Stack>
					</Stack>
				</Grid>
			</Stack>
		</DetailPage>
	)
}
