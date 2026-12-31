/**
 * A week of what is booked: of everything there is to book, or of one of it
 * with what else takes its time.
 *
 * @module
 */

import { Alert, Button, EmptyState, FormField, Skeleton, Stack, Text, ValueMenu } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded, Option } from '../../../app/view.js'
import { WeekCalendar, type CalendarDay } from '../week-calendar.js'

export type CalendarViewProps = {
	/** What may be booked, with the choice of all of it first. */
	resources: Option[]
	resource: string
	onResource: (id: string) => void
	/** The week that is drawn, in words. */
	week: string
	/** Weeks from the one drawn, or 0 for the one that is now. */
	onWeek: (by: -1 | 0 | 1) => void
	days: Loaded<CalendarDay[]>
	/** What is drawn is being read again, or for another week. */
	busy?: boolean
	/** Nothing may be booked at all. */
	none?: boolean
	onOpen: (id: string) => void
	/** Books from a minute of a day, by its key, or from whenever suits it. */
	onSlot: (day: string, minute?: number) => void
}

export default function CalendarView(props: CalendarViewProps): ReactNode {
	const { days } = props
	return (
		<Stack gap="md" aria-busy={props.busy}>
			<Stack direction="row" wrap align="end" gap="sm">
				<FormField label="예약 자원" width={240}>
					<ValueMenu label="예약 자원" value={props.resource} options={props.resources} choose={props.onResource} searchable />
				</FormField>
				<Stack direction="row" gap="sm">
					<Button variant="outline" onClick={() => props.onWeek(-1)}>‹ 이전 주</Button>
					<Button variant="outline" onClick={() => props.onWeek(0)}>이번 주</Button>
					<Button variant="outline" onClick={() => props.onWeek(1)}>다음 주 ›</Button>
				</Stack>
				<Text color="muted" role="status" style={{ paddingBlock: 6 }}>
					{props.week}
				</Text>
			</Stack>
			{days.error !== undefined && <Alert tone="danger">{days.error}</Alert>}
			{props.none && <EmptyState title="예약할 수 있는 자원이 없습니다." description="자산 화면에서 '예약 가능하게'를 누르세요." />}
			{!props.none && days.data === undefined && days.error === undefined && <Skeleton variant="rect" height={480} />}
			{!props.none && days.data !== undefined && <WeekCalendar days={days.data} onOpen={props.onOpen} onSlot={props.onSlot} />}
		</Stack>
	)
}
