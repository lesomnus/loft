/**
 * How long the workspace keeps its history and its access record, and may be
 * restored once closed, with what a change would take said before it is saved.
 *
 * @module
 */

import { Alert, Button, NumberField, SettingSection, Stack, Text } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import type { Loaded } from '../../../app/view.js'

/** In days, as they are written; empty for the deployment's, or for ever. */
export type Keep = { history: string; access: string; restore: string }

export type KeepViewProps = {
	keep: Keep
	onChange: (v: Keep) => void
	/** How long a closed workspace may be restored now: 30일. */
	restoreNow: string
	/** What the access record is kept for now, and what is waiting to be so. */
	now: Loaded<string>
	/** What saving it would take, a line each; not there while nothing is changed. */
	foreseen?: Loaded<string[]>
	onSave: () => Promise<void>
}

export default function KeepView(props: KeepViewProps): ReactNode {
	const { keep, now, foreseen } = props
	const [busy, setBusy] = useState(false)
	const set = (x: Partial<Keep>) => props.onChange({ ...keep, ...x })
	return (
		<SettingSection
			title="기록 보관"
			description="보관하는 기록은 모두 보입니다. 기간을 줄이면 배포가 정한 유예 기간이 지난 뒤에 적용되고, 그때까지는 그 전 기간을 지킵니다. 그 안에 되돌리면 아무것도 지워지지 않습니다."
		>
			<form
				onSubmit={(e) => {
					e.preventDefault()
					setBusy(true)
					void props.onSave().finally(() => setBusy(false))
				}}
			>
				<Stack gap="md">
					<NumberField
						label="이력 보관 (일)"
						hint="자산의 위치·담당·속성의 지난 기록, 끝난 예약·대여·실사·작업, 작업 기록을 이만큼 보관합니다. 비우면 영원히 보관합니다."
						min={1}
						max={36500}
						value={keep.history}
						onValueChange={(value) => set({ history: value })}
					/>
					<NumberField
						label="접속기록 보관 (일)"
						hint="누가 누구의 정보를 읽고 바꾸고 내려받았는지의 기록입니다. 비우면 배포의 기본값입니다."
						min={1}
						max={36500}
						value={keep.access}
						onValueChange={(value) => set({ access: value })}
					/>
					<NumberField
						label="닫은 뒤 복구 기간 (일)"
						hint={`워크스페이스가 닫힌 뒤 이 기간 안에는 운영자가 복구할 수 있고, 지나면 모든 데이터가 지워집니다. 비우면 배포의 기본값입니다. 지금은 ${props.restoreNow}입니다.`}
						min={1}
						max={36500}
						value={keep.restore}
						onValueChange={(value) => set({ restore: value })}
					/>
					{now.error !== undefined && <Alert tone="danger">{now.error}</Alert>}
					{now.data !== undefined && (
						<Text variant="caption" as="p">
							{now.data}
						</Text>
					)}
					{foreseen?.error !== undefined && <Alert tone="danger">{foreseen.error}</Alert>}
					{foreseen?.data !== undefined && (
						<Alert tone="warning" role="status">
							<Stack gap="sm">
								{foreseen.data.map((v) => (
									<Text as="p" key={v}>
										{v}
									</Text>
								))}
							</Stack>
						</Alert>
					)}
					<Stack direction="row" justify="end">
						<Button type="submit" variant="solid" loading={busy}>
							저장
						</Button>
					</Stack>
				</Stack>
			</form>
		</SettingSection>
	)
}
