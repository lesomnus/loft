/**
 * The first page: how much there is of what, and what waits for the person
 * who opened it.
 *
 * @module
 */

import {
	Alert,
	Badge,
	BarList,
	ButtonAnchor,
	DetailPage,
	Grid,
	List,
	ListItem,
	PageHeader,
	Section,
	SectionHeading,
	Skeleton,
	SkeletonGroup,
	Stack,
	Stat,
	Text,
} from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../app/hooks.js'
import type { Loaded, Mark, Tone } from '../../app/view.js'

/** `tone` is what it is drawn in while there is any. */
export type Figure = { label: string; value?: number; href: string; tone?: Tone }

export type Booking = { id: string; name: string; when: string; who?: string; state?: Mark; /** What is wrong with it, if anything. */ wrong?: string }

export type DashboardViewProps = {
	name: string
	workspace: string
	figures: Figure[]
	mine: Loaded<{ id: string; tag: string; name: string; state: Mark }[]>
	/** Something handed over waits for this person to say it arrived. */
	unacknowledged?: boolean
	bookings: Loaded<Booking[]>
	/** Not there for somebody who approves nothing. */
	requests?: Loaded<Booking[]>
	onBooking: (id: string) => void
	/** Not there for somebody who takes nothing back. */
	overdue?: Loaded<{ id: string; name: string; late: string }[]>
	low: Loaded<{ id: string; name: string; left: string }[]>
	notices: Loaded<{ id: string; name: string; text: string; when: string; unread: boolean }[]>
	types: Loaded<{ id: string; name: string; count: number }[]>
	/** How many there are of each kind, in a sentence. */
	kinds: string
}

export default function DashboardView(props: DashboardViewProps): ReactNode {
	const { mine, bookings, requests, overdue, low, notices, types } = props
	const narrow = useNarrow()
	// Beside the others where there is room, and on a phone the last: nobody waits for it.
	const kinds = (
		<Section>
			<SectionHeading title="유형별 자산" />
			{types.error !== undefined && <Alert tone="danger">{types.error}</Alert>}
			{types.data === undefined && types.error === undefined && <Skeleton variant="rect" height={96} />}
			{types.data !== undefined && <BarList aria-label="유형별 자산" items={types.data.map((t) => ({ key: t.id, label: t.name, value: t.count }))} />}
			<Text variant="caption">{props.kinds}</Text>
		</Section>
	)

	return (
		<DetailPage scrollbarLabel="대시보드 스크롤">
			{/* What is on its way shares one drawing: each of its own is a WebGL context, and there are two dozen here. */}
			<SkeletonGroup>
				<Stack gap="md" paddingTop="md">
					<PageHeader title={`안녕하세요, ${props.name}님`} description={props.workspace} />

					<Grid
						role="list"
						aria-label="한눈에 보기"
						columns={4}
						gap="sm"
						below={{ width: 560, columns: 2 }}
					>
						{props.figures.map((f) => (
							<Stat
								key={f.label}
								role="listitem"
								variant="tile"
								href={f.href}
								label={f.label}
								pending={f.value === undefined}
								value={
									<Text color={f.value ? f.tone : undefined} weight="semibold">
										{f.value}
									</Text>
								}
							/>
						))}
					</Grid>

					{/* A column each and not a row each: beside a long list a short one would be a hole. */}
					<Grid columns={2} gap="md" align="start" below={{ width: 720, columns: 1 }}>
						<Stack gap="md">
							<Section>
								<SectionHeading
									title="내가 가진 자산"
									actions={
										<ButtonAnchor size="compact" href="/me">
											전체
										</ButtonAnchor>
									}
								/>
								{props.unacknowledged && (
									<Alert
										tone="warning"
										role="note"
										actions={
											<ButtonAnchor size="compact" href="/me">
												확인하기
											</ButtonAnchor>
										}
									>
										인수 확인을 기다리는 지급이 있습니다.
									</Alert>
								)}
								<List dividers query={mine} empty="지급받은 자산이 없습니다.">
									{mine.data?.map((a) => (
										<ListItem key={a.id} href={`/assets/${a.id}`} title={a.name} description={a.tag} trailing={<Badge tone={a.state.tone}>{a.state.word}</Badge>} />
									))}
								</List>
							</Section>

							{requests !== undefined && (
								<Section>
									<SectionHeading
										title="승인 대기 예약"
										actions={
											<ButtonAnchor size="compact" href="/reservations?tab=approve">
												처리
											</ButtonAnchor>
										}
									/>
									<List dividers query={requests} empty="대기 중인 요청이 없습니다.">
										{requests.data?.map((b) => (
											<ListItem key={b.id} onClick={() => props.onBooking(b.id)} title={b.name} description={b.when} metadata={b.who} />
										))}
									</List>
								</Section>
							)}

							<Section>
								<SectionHeading
									title="재고 부족"
									actions={
										<ButtonAnchor size="compact" href="/stock">
											재고
										</ButtonAnchor>
									}
								/>
								<List dividers query={low} empty="모두 기준 이상입니다.">
									{low.data?.map((s) => (
										<ListItem key={s.id} title={s.name} trailing={<Badge tone="warning">{s.left}</Badge>} />
									))}
								</List>
							</Section>

							{!narrow && kinds}
						</Stack>
						<Stack gap="md">
							<Section>
								<SectionHeading
									title="이번 주 내 예약"
									actions={
										<ButtonAnchor size="compact" href="/reservations">
											예약하기
										</ButtonAnchor>
									}
								/>
								<List dividers query={bookings} empty="예정된 예약이 없습니다.">
									{bookings.data?.map((b) => (
										<ListItem
											key={b.id}
											onClick={() => props.onBooking(b.id)}
											title={b.name}
											description={b.when}
											trailing={
												<>
													{b.wrong !== undefined && <Badge tone="warning">{b.wrong}</Badge>}
													{b.state !== undefined && <Badge tone={b.state.tone}>{b.state.word}</Badge>}
												</>
											}
										/>
									))}
								</List>
							</Section>

							{overdue !== undefined && (
								<Section>
									<SectionHeading
										title="연체된 대여"
										actions={
											<ButtonAnchor size="compact" href="/custody?overdue=1">
												전체
											</ButtonAnchor>
										}
									/>
									<List dividers query={overdue} empty="연체가 없습니다.">
										{overdue.data?.map((x) => (
											<ListItem key={x.id} href={`/custody/${x.id}`} title={x.name} trailing={<Badge tone="danger">{x.late}</Badge>} />
										))}
									</List>
								</Section>
							)}

							<Section>
								<SectionHeading
									title="최근 알림"
									actions={
										<ButtonAnchor size="compact" href="/notifications">
											전체
										</ButtonAnchor>
									}
								/>
								<List dividers query={notices} empty="알림이 없습니다.">
									{notices.data?.map((n) => (
										<ListItem
											key={n.id}
											title={n.name}
											description={n.text}
											metadata={n.when}
											trailing={
												n.unread && (
													<Badge tone="info" size="xs">
														새 알림
													</Badge>
												)
											}
										/>
									))}
								</List>
							</Section>

							{narrow && kinds}
						</Stack>
					</Grid>
				</Stack>
			</SkeletonGroup>
		</DetailPage>
	)
}
