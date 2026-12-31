/**
 * One asset: what it is and where, what can be done with it, and beside that
 * a tab for its history and for each thing it has.
 *
 * @module
 */

import {
	ActionMenu,
	Alert,
	Badge,
	Breadcrumb,
	Breadcrumbs,
	Button,
	ButtonAnchor,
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

import { useNarrow } from '../../app/hooks.js'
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
	const narrow = useNarrow()
	return (
		<DetailPage scrollbarLabel="자산 스크롤">
			<Stack gap="md" paddingTop="md">
				<PageHeader
					collapseAt={760}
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
						<>
							{props.onAcknowledge !== undefined && (
								<Button variant="solid" onClick={props.onAcknowledge}>
									인수 확인
								</Button>
							)}
							{props.onMove !== undefined && <Button onClick={props.onMove}>이동</Button>}
							{!narrow && props.onChange !== undefined && <Button onClick={props.onChange}>정보·상태 변경</Button>}
							{props.onCustody !== undefined && <Button onClick={props.onCustody}>지급·대여</Button>}
							{!narrow && <Button onClick={props.onWork}>{props.workLabel}</Button>}
							{props.book !== undefined && (
								<ButtonAnchor href={props.book} variant="solid">
									예약
								</ButtonAnchor>
							)}
							{narrow && (
								<ActionMenu
									label="자산 더 보기"
									items={[...(props.onChange === undefined ? [] : [{ label: '정보·상태 변경', run: props.onChange }]), { label: props.workLabel, run: props.onWork }]}
								/>
							)}
						</>
					}
				/>
				<Grid columns={[340, '1fr']} gap="md" align="start" below={{ width: 860, columns: 1 }}>
					<Section>
						<SectionHeading title="정보" />
						<Stack gap="lg">
							<DescriptionList
								columns={1}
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
							<Stack direction="row" wrap gap="sm">
								{props.onAssign !== undefined && <Button variant="outline" onClick={props.onAssign}>소유·관리 담당</Button>}
								{props.onRelate !== undefined && <Button variant="outline" onClick={props.onRelate}>키트·그룹 연결</Button>}
								{props.onBookable !== undefined && <Button variant="outline" onClick={props.onBookable}>예약 가능하게</Button>}
								<ButtonAnchor variant="outline" href={props.print}>라벨 인쇄</ButtonAnchor>
								{props.onBind !== undefined && <Button variant="outline" onClick={props.onBind}>라벨 연결</Button>}
								{props.onErase !== undefined && (
									<Button variant="outline" danger onClick={props.onErase}>
										삭제
									</Button>
								)}
							</Stack>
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
