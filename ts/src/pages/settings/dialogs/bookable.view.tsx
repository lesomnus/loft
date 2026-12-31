import { Button, CheckboxField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, NumberField, Stack, SwitchField, Text } from '@lesomnus/nox'
import { useId, useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'

/** The rules as they are written: numbers as text, in the unit each field says. */
export type BookableDraft = {
	enabled: boolean
	approval: boolean
	/** Weekdays from Sunday's 0; none for always. */
	days: number[]
	from: string
	to: string
	min: string
	max: string
	before: string
	after: string
	horizon: string
	units: string
	group: string
}

export type BookableViewProps = {
	was: BookableDraft
	/** A group, whose units are what its members say. */
	pool: boolean
	onSubmit: (v: BookableDraft) => Promise<boolean>
	onClose: () => void
}

const weekdays = ['일', '월', '화', '수', '목', '금', '토']

export default function BookableView(props: BookableViewProps): ReactNode {
	const days = useId()
	const [v, setV] = useState(props.was)
	const set = (x: Partial<BookableDraft>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog} width={600}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>예약 자원 설정</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="lg">
						<Grid columns={2} gap="md" below={{ width: 380, columns: 1 }}>
							<SwitchField label="예약 받기" checked={v.enabled} onChange={(enabled) => set({ enabled })} />
							<SwitchField label="승인 필요" checked={v.approval} onChange={(approval) => set({ approval })} />
						</Grid>
						<Stack role="group" aria-labelledby={days} aria-describedby={`${days}-hint`} gap="sm">
							<Text id={days} variant="caption">
								운영 요일
							</Text>
							<Stack direction="row" wrap gap="md">
								{weekdays.map((w, i) => (
									<CheckboxField
										key={w}
										label={w}
										checked={v.days.includes(i)}
										onChange={(e) => set({ days: e.target.checked ? [...v.days, i].sort() : v.days.filter((d) => d !== i) })}
									/>
								))}
							</Stack>
							<Text id={`${days}-hint`} variant="caption">
								아무것도 고르지 않으면 언제나
							</Text>
						</Stack>
						<Grid columns={2} gap="md" below={{ width: 300, columns: 1 }}>
							<NumberField label="운영 시작 (시)" min={0} max={23} value={v.from} onValueChange={(value) => set({ from: value })} />
							<NumberField label="운영 끝 (시)" min={1} max={24} value={v.to} onValueChange={(value) => set({ to: value })} />
							<NumberField label="최소 (분)" min={0} value={v.min} onValueChange={(value) => set({ min: value })} />
							<NumberField label="최대 (시간)" min={0} value={v.max} onValueChange={(value) => set({ max: value })} />
							<NumberField label="준비 시간 (분)" min={0} value={v.before} onValueChange={(value) => set({ before: value })} />
							<NumberField label="정리 시간 (분)" min={0} value={v.after} onValueChange={(value) => set({ after: value })} />
							<NumberField label="며칠 앞까지" min={0} value={v.horizon} onValueChange={(value) => set({ horizon: value })} />
							<FormField label="배타 그룹">
								<input value={v.group} onChange={(e) => set({ group: e.target.value })} />
							</FormField>
						</Grid>
						<NumberField
							label="수량"
							hint={props.pool ? '그룹은 구성원 가운데 쓸 수 있는 것의 수를 따릅니다. 구성원이 없을 때만 적은 수입니다' : '여러 개를 한 자산으로 등록했을 때'}
							min={0}
							value={v.units}
							onValueChange={(value) => set({ units: value })}
						/>
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy}>
						저장
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
