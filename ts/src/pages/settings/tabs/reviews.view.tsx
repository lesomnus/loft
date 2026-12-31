/**
 * That somebody looked a month's access record over: saying so, and who did
 * before.
 *
 * @module
 */

import { Button, EmptyState, FormField, ResourceTable, SectionHeading, Stack, TableCell, TableRow } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import type { Loaded } from '../../../app/view.js'

export type ReviewRow = { id: string; period: string; who: string; when: string; calls: number; downloads: number; refused: number; found: string }

export type ReviewsViewProps = {
	/** The month a review recorded now is of: 2027년 3월. */
	month: string
	reviews: Loaded<ReviewRow[]>
	/** Answers false for one that was not recorded, which leaves what was written. */
	onReview: (found: string) => Promise<boolean>
}

export default function ReviewsView(props: ReviewsViewProps): ReactNode {
	const [note, setNote] = useState('')
	const { month, reviews } = props
	const rows = reviews.data ?? []
	return (
		<Stack as="section" gap="sm">
			<SectionHeading title="점검 기록" />
			<FormField label="점검 결과" hint={`${month}의 접속기록을 점검했다는 기록으로 남습니다: 누가, 언제, 그때 기록이 몇 건이었는지와 함께.`}>
				<textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="예: 이상 없음. 내려받기 2건 모두 사유 확인" />
			</FormField>
			<Stack direction="row" justify="end">
				<Button
					variant="solid"
					onClick={async () => {
						if (await props.onReview(note)) setNote('')
					}}
				>
					{month} 점검 완료로 기록
				</Button>
			</Stack>
			{reviews.data?.length === 0 && (
				<EmptyState size="compact" titleAs="p" title="아직 점검 기록이 없습니다." description="점검을 기록하면 여기에 남습니다." role="status" />
			)}
			{reviews.data?.length !== 0 && (
				<ResourceTable
					label="점검 기록"
					query={reviews}
					collapseAt={760}
					fillHeight={false}
					columns={[
						{ key: 'period', header: '점검한 기간', width: 170, grow: true, narrow: 'primary' },
						{ key: 'who', header: '점검한 사람', width: 90 },
						{ key: 'when', header: '기록한 때', width: 140 },
						{ key: 'calls', header: '호출', width: 60, align: 'end', narrowLabel: true },
						{ key: 'downloads', header: '내려받기', width: 70, align: 'end', narrowLabel: true },
						{ key: 'refused', header: '거부', width: 60, align: 'end', narrowLabel: true },
						{ key: 'found', header: '점검 결과', width: 180, grow: true },
					]}
				>
					{rows.map((r) => (
						<TableRow key={r.id}>
							<TableCell>{r.period}</TableCell>
							<TableCell>{r.who}</TableCell>
							<TableCell>{r.when}</TableCell>
							<TableCell>{r.calls}</TableCell>
							<TableCell>{r.downloads}</TableCell>
							<TableCell>{r.refused}</TableCell>
							<TableCell>{r.found}</TableCell>
						</TableRow>
					))}
				</ResourceTable>
			)}
		</Stack>
	)
}
