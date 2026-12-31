/**
 * A week drawn against its hours, a day to a column: what is booked, over
 * what else takes the time, over the hours, any of which is pressed to book
 * from it. On a phone it is a list of each day instead.
 *
 * Loft's own, since Nox's calendar is of days and has no hours. It is told
 * days and minutes of them, and knows of no zone.
 *
 * By keyboard the hours are one stop of Tab, and the arrows go among them;
 * what is booked is a button each.
 *
 * @module
 */

import { Badge, Button, List, ListItem, Section, SectionHeading, Text, Tooltip } from '@lesomnus/nox'
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'

import { useNarrow } from '../../app/hooks.js'
import type { Mark } from '../../app/view.js'
import styles from './week-calendar.module.css'

/** `from` and `to` are minutes of the day it is in, and `time` is when it is, in words. */
type Span = { from: number; to: number; time: string }

export type CalendarBooking = Span & {
	id: string
	name: string
	/** What it booked, where the calendar is of more than one thing. */
	what?: string
	who: string
	state: Mark
	/** What it is drawn as: one's own, somebody else's, one not settled yet, one being used now, and one nobody came to. */
	look: 'mine' | 'others' | 'waiting' | 'now' | 'missed'
	/** What is wrong with it, if anything. */
	wrong?: string
}

/** What takes the time and is no booking: outside the opening hours, or somebody has it, or it is mended. */
export type CalendarBusy = Span & { kind: 'closed' | 'out' | 'waiting' | 'other'; text: string }

export type CalendarDay = {
	key: string
	/** Over its column, and in full. */
	short: string
	name: string
	today?: boolean
	bookings: CalendarBooking[]
	busy: CalendarBusy[]
}

export type WeekCalendarProps = {
	days: CalendarDay[]
	onOpen: (id: string) => void
	/** Books from a minute of a day, or from whenever suits it. */
	onSlot: (day: string, minute?: number) => void
}

/** The hours that are always drawn; a booking wholly outside them brings its own. */
const usual = { first: 7, last: 22 }

export function WeekCalendar(props: WeekCalendarProps): ReactNode {
	return useNarrow() ? <Days {...props} /> : <Week {...props} />
}

function Week(props: WeekCalendarProps): ReactNode {
	const { days } = props
	const box = useRef<HTMLDivElement>(null)
	const [at, setAt] = useState({ day: Math.max(0, days.findIndex((d) => d.today)), hour: 9 })
	let { first, last } = usual
	for (const [i, d] of days.entries())
		for (const b of d.bookings) {
			if (b.to > usual.first * 60 && b.from < usual.last * 60) continue
			// The end of one that began the day before is seen where it began.
			if (b.from === 0 && i > 0 && days[i - 1].bookings.some((v) => v.id === b.id)) continue
			first = Math.min(first, Math.floor(b.from / 60))
			last = Math.max(last, Math.ceil(b.to / 60))
		}
	// The same for every day, as wide as the busiest needs: a week is read by its columns.
	const width = Math.max(104, 44 * Math.max(...days.map((d) => across(d.bookings))))
	const hours = Array.from({ length: last - first }, (_, i) => first + i)
	const stop = { day: at.day, hour: Math.min(Math.max(at.hour, first), last - 1) }

	const move = (e: KeyboardEvent) => {
		const by = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]
		if (by === undefined || e.altKey || e.ctrlKey || e.metaKey) return
		e.preventDefault()
		box.current?.querySelector<HTMLElement>(`[data-slot="${stop.day + by[0]}-${stop.hour + by[1]}"]`)?.focus()
	}
	// Where a span is in its day's column, or nothing where that has no part of it.
	const place = (s: Span) => {
		const [from, to] = [Math.max(s.from, first * 60), Math.min(s.to, last * 60)]
		return to <= from ? undefined : { top: `${(from - first * 60) / 60}`, height: `${(to - from) / 60}` }
	}
	const hung = (p: { top: string; height: string }) => ({ top: `calc(var(--hour) * ${p.top})`, height: `calc(var(--hour) * ${p.height})` })

	return (
		<div className={styles.frame} ref={box}>
			<div className={styles.week} style={{ gridTemplateColumns: `48px repeat(${days.length}, minmax(${width}px, 1fr))`, minWidth: 48 + days.length * width }}>
				<div className={styles.hours} aria-hidden="true">
					{hours.map((h) => (
						<div key={h}>{h}:00</div>
					))}
				</div>
				{days.map((d, i) => (
					<div key={d.key} className={styles.day} role="group" aria-label={d.name}>
						<div className={styles.head} data-today={d.today || undefined} aria-hidden="true">
							{d.short}
						</div>
						<div className={styles.slots}>
							{hours.map((h) => (
								<button
									key={h}
									type="button"
									className={styles.slot}
									data-nox-focus-ring="inset"
									data-slot={`${i}-${h}`}
									aria-label={`${d.name} ${h}시부터 예약`}
									tabIndex={stop.day === i && stop.hour === h ? 0 : -1}
									onFocus={() => setAt({ day: i, hour: h })}
									onKeyDown={move}
									onClick={(e) => {
										// The half of the hour that was pressed; a key presses all of it.
										const r = e.currentTarget.getBoundingClientRect()
										props.onSlot(d.key, h * 60 + (e.detail > 0 && e.clientY > r.top + r.height / 2 ? 30 : 0))
									}}
								/>
							))}
							{d.busy.map((b, j) => {
								const p = place(b)
								return (
									p !== undefined && (
										<div key={j} className={styles.busy} data-kind={b.kind} style={hung(p)}>
											{b.text}
										</div>
									)
								)
							})}
							{lanes(d.bookings).map(({ booking: b, lane, of }) => {
								const p = place(b)
								const state = b.look === 'mine' || b.look === 'others' ? undefined : b.state.word
								const [name, ...rest] = [b.name, b.wrong, b.time, state, b.what, b.who].filter((v) => v !== undefined && v !== '')
								const all = [name, ...rest].join(' · ')
								// Whole lines or none: what there is no room for is said over it, and when it is opened.
								const lines = p === undefined ? 0 : Math.max(1, Math.floor((Number(p.height) * 44 - 6) / 15.6))
								return (
									p !== undefined && (
										<Tooltip key={b.id} content={all}>
											<button
												type="button"
												className={styles.booking}
												data-nox-focus-ring="inset"
												data-look={b.look}
												data-beside={of > 1 || undefined}
												data-wrong={b.wrong !== undefined || undefined}
												aria-haspopup="dialog"
												aria-label={all}
												style={{ ...hung(p), left: `calc(100% * ${lane / of} + 2px)`, width: `calc(100% / ${of} - 4px)` }}
												onClick={() => props.onOpen(b.id)}
											>
												<span style={of > 1 ? { WebkitLineClamp: lines } : undefined}>{name}</span>
												{of === 1 && rest.slice(0, lines - 1).map((v, k) => <span key={k}>{v}</span>)}
											</button>
										</Tooltip>
									)
								)
							})}
						</div>
					</div>
				))}
			</div>
		</div>
	)
}

/** Bookings of one day, those at the same time beside each other: each in the first lane that is free, of as many as those that touch it need. */
function lanes(bookings: CalendarBooking[]): { booking: CalendarBooking; lane: number; of: number }[] {
	const out: { booking: CalendarBooking; lane: number; of: number }[] = []
	let group: typeof out = []
	let ends: number[] = []
	const over = () => {
		for (const v of group) v.of = ends.length
		out.push(...group)
		group = []
		ends = []
	}
	for (const booking of [...bookings].sort((a, b) => a.from - b.from || b.to - a.to)) {
		if (ends.every((v) => v <= booking.from)) over()
		const free = ends.findIndex((v) => v <= booking.from)
		const lane = free < 0 ? ends.length : free
		ends[lane] = booking.to
		group.push({ booking, lane, of: 1 })
	}
	over()
	return out
}

/** How many lanes a day needs at its busiest: a day with more is drawn wider. */
function across(bookings: CalendarBooking[]): number {
	return Math.max(1, ...lanes(bookings).map((v) => v.of))
}

/** What is in a day, in order: what is booked, and what else takes it but for the hours nobody books in. */
function rowsOf(d: CalendarDay): (CalendarBooking | CalendarBusy)[] {
	return [...d.bookings, ...d.busy.filter((b) => b.kind !== 'closed')].sort((a, b) => a.from - b.from)
}

function Days(props: WeekCalendarProps): ReactNode {
	const { days } = props
	const [before, setBefore] = useState(false)
	// From today on, in the week that has it: what is over is asked for.
	const today = days.findIndex((d) => d.today)
	const past = today < 0 ? 0 : days.slice(0, today).filter((d) => rowsOf(d).length > 0).length
	const drawn = before || today < 0 ? days : days.slice(today)
	// Days with nothing in them, a line each and together, between those with something.
	const runs: CalendarDay[][] = []
	for (const d of drawn) {
		const last = runs.at(-1)
		if (last !== undefined && rowsOf(d).length === 0 && rowsOf(last[0]).length === 0) last.push(d)
		else runs.push([d])
	}
	const closedOf = (d: CalendarDay) => {
		const closed = d.busy.filter((b) => b.kind === 'closed')
		return closed.length === 0 ? undefined : `${closed[0].text} ${closed.map((b) => b.time).join(', ')}`
	}
	const title = (d: CalendarDay) => (
		<>
			{d.name} {d.today && <Badge tone="info">오늘</Badge>}
		</>
	)
	const book = (d: CalendarDay) => (
		<Button aria-label={`${d.name}에 예약`} onClick={() => props.onSlot(d.key)}>
			예약
		</Button>
	)

	return (
		<div className={styles.days}>
			{past > 0 && !before && (
				<Button variant="outline" onClick={() => setBefore(true)}>
					지난 예약이 있는 {past}일 보기
				</Button>
			)}
			{runs.map((run) =>
				rowsOf(run[0]).length === 0 ? (
					<Section key={run[0].key} aria-label="예약이 없는 날">
						<List dividers size="compact">
							{run.map((d) => (
								<ListItem key={d.key} title={title(d)} description={closedOf(d)} trailing={<Text variant="caption">예약 없음</Text>} actions={book(d)} />
							))}
						</List>
					</Section>
				) : (
					run.map((d) => {
						const closed = closedOf(d)
						return (
							<Section key={d.key} aria-label={d.name}>
								<SectionHeading title={title(d)} actions={book(d)} />
								{closed !== undefined && (
									<Text as="p" variant="caption">
										{closed}
									</Text>
								)}
								<List dividers>
									{rowsOf(d).map((b, i) =>
										'id' in b ? (
											<ListItem
												key={b.id}
												onClick={() => props.onOpen(b.id)}
												truncate={false}
												title={b.name}
												description={[b.time, b.what, b.who].filter(Boolean).join(' · ')}
												trailing={
													<>
														<Badge tone={b.state.tone}>{b.state.word}</Badge>
														{b.wrong !== undefined && <Badge tone="warning">{b.wrong}</Badge>}
													</>
												}
											/>
										) : (
											<ListItem key={`busy-${i}`} truncate={false} title={<Text color="muted">{b.text}</Text>} description={b.time} />
										),
									)}
								</List>
							</Section>
						)
					})
				),
			)}
		</div>
	)
}
