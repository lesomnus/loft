import { Button, FormField, NumberField, SettingSection, Stack, SwitchField } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import type { Option } from '../../../app/view.js'

export type Place = {
	/** Each empty for the deployment's. */
	timezone: string
	currency: string
	/** In minutes. */
	noShow: string
	/** Nobody checks in, so nothing is let go of for it. */
	unchecked: boolean
}

export type PlaceViewProps = {
	place: Place
	/** The deployment's own first, of an empty value. */
	timezones: Option[]
	currencies: Option[]
	onSave: (v: Place) => Promise<void>
}

export default function PlaceView(props: PlaceViewProps): ReactNode {
	const [v, setV] = useState(props.place)
	const [busy, setBusy] = useState(false)
	const set = (x: Partial<Place>) => setV((was) => ({ ...was, ...x }))
	return (
		<SettingSection title="지역과 예약">
			<form
				onSubmit={(e) => {
					e.preventDefault()
					setBusy(true)
					void props.onSave(v).finally(() => setBusy(false))
				}}
			>
				<Stack gap="md">
					<FormField label="시간대" hint="파일의 날짜, 알림의 시각, 하루 단위 집계가 이 시간대를 따릅니다. 비우면 배포의 기본값입니다.">
						<select value={v.timezone} onChange={(e) => set({ timezone: e.target.value })}>
							{props.timezones.map((o) => (
								<option key={o.value} value={o.value}>
									{o.label}
								</option>
							))}
						</select>
					</FormField>
					<FormField label="통화" hint="새 구매와 작업의 금액이 이 통화로 기록됩니다. 이미 기록된 금액은 그대로입니다.">
						<select value={v.currency} onChange={(e) => set({ currency: e.target.value })}>
							{props.currencies.map((o) => (
								<option key={o.value} value={o.value}>
									{o.label}
								</option>
							))}
						</select>
					</FormField>
					<NumberField
						label="노쇼 해제 (분)"
						hint="회의실 예약이 시작되고 이만큼 지나도록 체크인하지 않으면 예약을 풉니다. 비우면 배포의 기본값입니다."
						min={1}
						max={1440}
						value={v.noShow}
						disabled={v.unchecked}
						onValueChange={(value) => set({ noShow: value })}
					/>
					<SwitchField label="체크인을 받지 않음" checked={v.unchecked} onChange={(unchecked) => set({ unchecked })} />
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
