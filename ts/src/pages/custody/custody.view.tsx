/**
 * One hand-over: who has what, since when and until when. On a phone, where
 * things change hands, what is done with it is under the thumb.
 *
 * @module
 */

import {
	Badge,
	Box,
	Breadcrumb,
	Breadcrumbs,
	Button,
	DescriptionList,
	DetailPage,
	Divider,
	Grid,
	List,
	ListItem,
	PageHeader,
	Section,
	SectionHeading,
	Stack,
	Text,
} from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../app/hooks.js'
import type { Loaded, Mark } from '../../app/view.js'

export type CustodyLineRow = {
	id: string
	name: string
	/** The asset's page: nothing for some of a stock. */
	href?: string
	/** How it was when it was handed over. */
	condition?: string
	/** Still out, how many of it are, or when it came back. */
	state: Mark
}

export type CustodyViewProps = {
	/** 지급 or 대여. */
	kind: string
	who: string
	state: Mark
	facts: { label: string; value: string }[]
	lines: Loaded<CustodyLineRow[]>
	/** Whoever is signed in is who it was handed to: what they are here for is to say it arrived. */
	mine?: boolean
	/** Each not there where it cannot be done, or not by who is signed in. */
	onAcknowledge?: () => void
	onExtend?: () => void
	onReturn?: () => void
}

export default function CustodyView(props: CustodyViewProps): ReactNode {
	const narrow = useNarrow()
	const { lines } = props
	const size = narrow ? 'large' : 'default'
	const arrived = props.onAcknowledge !== undefined && (props.mine === true || props.onReturn === undefined)
	const any = props.onAcknowledge !== undefined || props.onExtend !== undefined || props.onReturn !== undefined
	const actions = any && (
		<>
			{props.onExtend !== undefined && (
				<Button variant="outline" onClick={props.onExtend} size={size}>
					기한 연장
				</Button>
			)}
			{props.onAcknowledge !== undefined && (
				<Button onClick={props.onAcknowledge} variant={arrived ? 'solid' : 'outline'} size={size}>
					인수 확인
				</Button>
			)}
			{props.onReturn !== undefined && (
				<Button onClick={props.onReturn} variant={arrived ? 'outline' : 'solid'} size={size}>
					반납 받기
				</Button>
			)}
		</>
	)

	const page = (
		<DetailPage scrollbarLabel="지급·대여 스크롤">
			<Stack gap="md" paddingTop="md">
				<PageHeader
					breadcrumb={
						<Breadcrumbs aria-label="위치">
							<Breadcrumb href="/custody">지급·대여</Breadcrumb>
						</Breadcrumbs>
					}
					title={`${props.kind}: ${props.who}`}
					metadata={<Badge tone={props.state.tone}>{props.state.word}</Badge>}
					actions={narrow ? undefined : actions}
				/>
				<Grid columns={2} gap="md" align="start" below={{ width: 720, columns: 1 }}>
					<Section>
						<SectionHeading title="내용" />
						<DescriptionList columns={2} collapseAt={300} rows={props.facts.map((f) => ({ ...f, value: <Text size="md">{f.value}</Text> }))} />
					</Section>
					<Section>
						<SectionHeading title="품목" />
						<List dividers aria-label="품목" query={lines} empty="없습니다.">
							{lines.data?.map((l) => (
								<ListItem key={l.id} href={l.href} truncate={false} title={l.name} description={l.condition} trailing={<Badge tone={l.state.tone}>{l.state.word}</Badge>} />
							))}
						</List>
					</Section>
				</Grid>
			</Stack>
		</DetailPage>
	)
	if (!narrow || !any) return page
	// Under what scrolls, and not over it, where the page fades out.
	return (
		<Stack height="100%" minHeight={0}>
			{page}
			<Divider decorative />
			<Box padding="sm" background="canvas">
				<Grid columns={[props.onExtend, props.onAcknowledge, props.onReturn].filter((f) => f !== undefined).length} gap="sm">
					{actions}
				</Grid>
			</Box>
		</Stack>
	)
}
