/**
 * One count: how it stands, what was found, and the scanning. On a phone,
 * which somebody walks around a room with, the scanning stays under the thumb
 * while what was found scrolls above it.
 *
 * @module
 */

import {
	Alert,
	Badge,
	Breadcrumb,
	Breadcrumbs,
	Button,
	DetailPage,
	FormField,
	Grid,
	List,
	ListItem,
	PageHeader,
	Pagination,
	Section,
	SectionHeading,
	Stack,
	Stat,
	Text,
} from '@lesomnus/nox'
import { useRef, useState, type ReactNode } from 'react'

import { useNarrow } from '../../app/hooks.js'
import type { Loaded, Mark, Option, Tone } from '../../app/view.js'
import styles from './count.module.css'

/** A kind of finding, or what nothing was done about yet. */
export type Filter = 'seen' | 'misplaced' | 'missing' | 'unknown' | 'open'

export type FindingRow = {
	id: string
	kind: Mark
	name: string
	/** The asset's page: nothing for a label that is none's. */
	href?: string
	/** Where it should be, and where it was seen. */
	where?: string
	when: string
	resolution: Mark
	resolvable: boolean
}

export type CountViewProps = {
	name: string
	state: Mark
	/** Where it is, since when and until when, in a line. */
	facts: string
	/** `tone` is what it is drawn in while there is any. */
	figures: { filter: Filter; label: string; value: number; tone?: Tone }[]
	/** Which of them the findings are narrowed to, or empty. */
	filter: Filter | ''
	onFilter: (v: Filter | '') => void
	findings: Loaded<FindingRow[]>
	page: number
	pages: number
	onPage: (page: number) => void
	/** Not there once it is over. */
	scanning?: {
		spaces: Option[]
		/** The space things are found in, or empty for the count's own. */
		at: string
		onAt: (v: string) => void
		/** How many scans wait to be sent. */
		queued: number
		onFlush: () => void
		onScan: (code: string) => void
	}
	/** The camera, drawn while it is turned on. */
	camera?: ReactNode
	/** Each not there for somebody who may not. */
	onReconcile?: () => void
	onEnd?: () => void
	onResolve: (id: string) => void
}

export default function CountView(props: CountViewProps): ReactNode {
	const narrow = useNarrow()
	const input = useRef<HTMLInputElement>(null)
	const [code, setCode] = useState('')
	const [camera, setCamera] = useState(false)
	const { findings, scanning } = props
	// A phone's screen has no room for the camera, a tag to type and what was
	// found: while it looks, nothing is typed, and it is no higher than a strip.
	const looking = narrow && camera

	const scan = scanning !== undefined && (
		<Section aria-label="스캔" style={narrow ? { padding: 12 } : undefined}>
			{!narrow && <SectionHeading title="스캔" />}
			{scanning.queued > 0 && (
				<Alert
					tone="warning"
					role="status"
					actions={
						<Button variant="outline" onClick={scanning.onFlush}>
							지금 보내기
						</Button>
					}
				>
					보내지 못한 스캔 {scanning.queued}건
				</Alert>
			)}
			{camera && (narrow ? <div className={styles.camera}>{props.camera}</div> : props.camera)}
			<form
				onSubmit={(e) => {
					e.preventDefault()
					scanning.onScan(code)
					// For the next one a scanner types.
					setCode('')
					input.current?.focus()
				}}
			>
				<Grid columns={narrow ? ['1fr', 'auto'] : ['1fr', '2fr', 'auto']} gap="sm" align="end">
					<FormField label="발견 위치" style={narrow && !looking ? { gridColumn: '1 / -1' } : undefined}>
						<select value={scanning.at} onChange={(e) => scanning.onAt(e.target.value)}>
							<option value="">(범위 공간)</option>
							{scanning.spaces.map((o) => (
								<option key={o.value} value={o.value}>
									{o.label}
								</option>
							))}
						</select>
					</FormField>
					{!looking && (
						<FormField label="태그">
							<input
								ref={input}
								value={code}
								onChange={(e) => setCode(e.target.value)}
								placeholder="QR을 스캔하거나 태그를 입력 후 Enter"
								autoFocus
								autoCapitalize="characters"
								autoComplete="off"
								enterKeyHint="send"
							/>
						</FormField>
					)}
					<Button variant={camera ? 'default' : 'solid'} onClick={() => setCamera(!camera)} size="large">
						{camera ? '카메라 끄기' : '카메라'}
					</Button>
				</Grid>
			</form>
		</Section>
	)

	const page = (
		<DetailPage scrollbarLabel="실사 스크롤">
			<Stack gap="md" paddingTop="md">
				<PageHeader
					breadcrumb={
						<Breadcrumbs aria-label="위치">
							<Breadcrumb href="/counts">실사</Breadcrumb>
						</Breadcrumbs>
					}
					title={props.name}
					metadata={
						<>
							<Badge tone={props.state.tone}>{props.state.word}</Badge>
							<Text color="muted">{props.facts}</Text>
						</>
					}
					actions={
						(props.onReconcile !== undefined || props.onEnd !== undefined) && (
							<>
								{props.onReconcile !== undefined && <Button onClick={props.onReconcile}>대조</Button>}
								{props.onEnd !== undefined && <Button onClick={props.onEnd}>실사 종료</Button>}
							</>
						)
					}
				/>
				{/* On a phone three and two, each row filled. */}
				<Stack direction="row" wrap role="group" aria-label="결과 거르기" gap="sm">
					{props.figures.map((f) => (
						<Stat
							key={f.filter}
							variant="tile"
							style={{ flex: '1 1 96px' }}
							pressed={props.filter === f.filter}
							onClick={() => props.onFilter(props.filter === f.filter ? '' : f.filter)}
							label={f.label}
							value={
								<Text color={f.value > 0 ? f.tone : undefined} weight="semibold">
									{f.value}
								</Text>
							}
						/>
					))}
				</Stack>
				{!narrow && scan}
				<Section aria-labelledby="count-findings">
					<SectionHeading
						title="결과"
						titleId="count-findings"
						actions={props.filter !== '' && <Button variant="outline" onClick={() => props.onFilter('')}>전체 보기</Button>}
					/>
					<List dividers aria-label="결과" query={findings} empty="아직 없습니다.">
						{findings.data?.map((f) => (
							<ListItem
								key={f.id}
								href={f.href}
								truncate={false}
								title={f.name}
								description={[f.where, f.when].filter(Boolean).join(' · ')}
								trailing={
									<>
										<Badge tone={f.kind.tone}>{f.kind.word}</Badge>
										<Badge tone={f.resolution.tone}>{f.resolution.word}</Badge>
									</>
								}
								actions={
									f.resolvable && (
										<Button onClick={() => props.onResolve(f.id)}>
											처리
										</Button>
									)
								}
							/>
						))}
					</List>
				</Section>
				<Pagination zeroBased page={props.page} pages={props.pages} onPageChange={props.onPage} />
			</Stack>
		</DetailPage>
	)
	if (!narrow || scan === false) return page
	// Under what scrolls, and not over it, where the page fades out.
	return (
		<Stack height="100%" minHeight={0}>
			{page}
			<Stack padding="sm" background="canvas">
				{scan}
			</Stack>
		</Stack>
	)
}
