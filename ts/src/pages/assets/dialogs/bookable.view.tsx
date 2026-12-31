import { Button, CheckboxField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, Grid, NumberField, Stack, Text } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'

export type MakeBookable = { approval: boolean; hours: boolean; maxHours: string; after: string }

export type BookableViewProps = {
	/** What is usual for its kind. */
	usual: MakeBookable
	/** A group is a pool: as many bookings at a time as it has members to give. */
	pool: boolean
	onSubmit: (v: MakeBookable) => Promise<boolean>
	onClose: () => void
}

export default function BookableView(props: BookableViewProps): ReactNode {
	const [v, setV] = useState(props.usual)
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })
	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>예약 가능하게</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<CheckboxField label="관리자 승인 필요" checked={v.approval} onChange={(e) => setV({ ...v, approval: e.target.checked })} />
						<CheckboxField label="평일 08–20시에만" checked={v.hours} onChange={(e) => setV({ ...v, hours: e.target.checked })} />
						<Grid columns={2} gap="md" below={{ width: 380, columns: 1 }}>
							<NumberField label="최대 이용 시간 (시간)" min={1} value={v.maxHours} onValueChange={(value) => setV({ ...v, maxHours: value })} />
							<NumberField label="정리 시간 (분)" min={0} value={v.after} onValueChange={(value) => setV({ ...v, after: value })} />
						</Grid>
						{props.pool && (
							<Text variant="caption" as="p">
								그룹은 풀입니다. 구성원 가운데 쓸 수 있는 것(주문·분실·불용·폐기가 아닌 것)의 수만큼 예약을 받고, 구성원이 바뀌면 그 수를 따릅니다.
							</Text>
						)}
						<Text variant="caption" as="p">
							세부 운영 시간과 배타 그룹은 설정 › 예약 자원에서 바꿀 수 있습니다.
						</Text>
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
