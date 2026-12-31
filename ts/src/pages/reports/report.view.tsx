/**
 * One report: what it counts, what it is narrowed by, its CSV, and what it
 * came to. The table in it is a view of its own, one for each report.
 *
 * @module
 */

import {
	Alert,
	Button,
	DatePicker,
	type DatePickerRange,
	Disclosure,
	EmptyState,
	FormField,
	Grid,
	Section,
	SectionHeading,
	Skeleton,
	Stack,
	Text,
	ValueMenu,
} from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import type { Option } from '../../app/view.js'

/** A period: its first day and its last, as a date input writes them. */
export type Days = { from: string; to: string }

export type ReportViewProps = {
	title: string
	/** What is counted, in a line. */
	about: string
	/** And how, for whoever asks. */
	detail: string
	onDownload: () => void
	/** What it is narrowed by. */
	filters?: { label: string; value: string; options: Option[]; onChoose: (v: string) => void }[]
	/** The days it is of, and those a press sets. */
	period?: { days: Days; onDays: (v: Days) => void; quick: { label: string; days: Days }[] }
	/** What it came to, in a line. */
	summary?: string
	error?: string
	/** Not here yet. */
	pending?: boolean
	/** What is drawn is what was asked for before, until this is here. */
	busy?: boolean
	/** What to say in place of the table, when there is nothing to count. */
	empty?: string
	/** The table. */
	children?: ReactNode
}

/** `2026-12-02` as the pages write a day: 2026. 12. 2. */
const written = (day: string) => day.split('-').map(Number).join('. ') + '.'

export default function ReportView(props: ReportViewProps): ReactNode {
	const { filters, period } = props
	// A first day pressed, until the last one is.
	const [half, setHalf] = useState<DatePickerRange>()
	return (
		<Section aria-busy={props.busy}>
			<SectionHeading title={props.title} actions={<Button variant="outline" onClick={props.onDownload}>CSV 내려받기</Button>} />
			<Stack gap="md">
				<Disclosure summary={<Text variant="caption">{props.about}</Text>} label="자세히" openLabel="접기">
					<Text variant="caption" as="p">
						{props.detail}
					</Text>
				</Disclosure>
				{filters !== undefined && (
					<Grid role="search" aria-label={`${props.title} 거르기`} columns={4} gap="sm" below={{ width: 640, columns: 2 }}>
						{filters.map((f) => (
							<FormField key={f.label} label={f.label}>
								<ValueMenu label={f.label} value={f.value} options={f.options} choose={f.onChoose} alignItemWithTrigger />
							</FormField>
						))}
					</Grid>
				)}
				{period !== undefined && (
					<Stack direction="row" wrap gap="sm" align="end" role="group" aria-label={`${props.title} 기간`}>
						{/* Nox's and not the browser's: the days of a report are written one way for everybody who reads it. */}
						<FormField label="기간" width={260}>
							<DatePicker
								label="기간"
								mode="range"
								clearable={false}
								formatDate={written}
								value={half ?? { start: period.days.from, end: period.days.to }}
								onChange={(v) => {
									setHalf(v?.end === null ? v : undefined)
									if (v !== null && v.end !== null) period.onDays({ from: v.start, to: v.end })
								}}
							/>
						</FormField>
						{period.quick.map((q) => (
							<Button
								key={q.label}
								variant="outline"
								onClick={() => {
									setHalf(undefined)
									period.onDays(q.days)
								}}
							>
								{q.label}
							</Button>
						))}
					</Stack>
				)}
				{props.error !== undefined && <Alert tone="danger">{props.error}</Alert>}
				{props.pending === true && <Skeleton variant="rect" height={320} />}
				{props.summary !== undefined && <Text as="p">{props.summary}</Text>}
				{props.empty !== undefined && <EmptyState size="compact" titleAs="p" title={props.empty} role="status" />}
				{props.children}
			</Stack>
		</Section>
	)
}
