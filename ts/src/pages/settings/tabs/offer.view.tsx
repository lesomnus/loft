/**
 * Asking a member to pay for the workspace. They answer where a payer pays,
 * which is not here (D81).
 *
 * @module
 */

import { Button, EmptyState, FormField, SettingSection, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import type { Option } from '../../../app/view.js'

export type OfferViewProps = {
	/** Whoever may be asked: nobody who is leaving, nor who pays already. */
	members: Option[]
	/** Whoever is signed in pays for it already. */
	mine: boolean
	onOffer: (id: string) => Promise<unknown>
}

export default function OfferView(props: OfferViewProps): ReactNode {
	const [member, setMember] = useState('')
	const [busy, setBusy] = useState(false)
	// One who can be asked no more is chosen no more.
	const chosen = props.members.some((o) => o.value === member) ? member : ''
	return (
		<SettingSection
			title="결제 담당 제안"
			description={`제안받은 사람이 받아들이면 이번 기간이 끝난 뒤부터 그 사람이 냅니다. 새 제안은 전의 제안을 거둡니다.${props.mine ? '' : ' 내가 내려면 나에게 제안하세요.'}`}
		>
			{props.members.length === 0 ? (
				<EmptyState size="compact" titleAs="p" title="제안할 수 있는 구성원이 없습니다." />
			) : (
				<form
					onSubmit={(e) => {
						e.preventDefault()
						if (chosen === '') return
						setBusy(true)
						void props.onOffer(chosen).finally(() => setBusy(false))
					}}
				>
					<Stack direction="row" wrap align="end" gap="sm">
						<FormField label="제안할 구성원" grow={1} basis={200}>
							<select value={chosen} onChange={(e) => setMember(e.target.value)} required>
								<option value="">고르세요</option>
								{props.members.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						<Button type="submit" variant="solid" disabled={chosen === ''} loading={busy}>
							제안
						</Button>
					</Stack>
				</form>
			)}
		</SettingSection>
	)
}
