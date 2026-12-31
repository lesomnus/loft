import { Badge, List, ListItem, SettingSection } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type CreditViewProps = {
	/** What is left of each, of what, and until when; `soon` is one that runs out before long. */
	credits: { id: string; text: string; soon: boolean }[]
}

export default function CreditView(props: CreditViewProps): ReactNode {
	return (
		<SettingSection
			title="크레딧"
			description="결제 서비스가 이 워크스페이스에 준 크레딧입니다. 청구서를 확정할 때, 어느 결제 계정의 청구서든 이 워크스페이스의 줄에서 먼저 빼고 만료가 빠른 것부터 씁니다."
		>
			<List dividers aria-label="크레딧">
				{props.credits.map((c) => (
					<ListItem key={c.id} truncate={false} title={c.text} trailing={c.soon && <Badge tone="warning">곧 만료</Badge>} />
				))}
			</List>
		</SettingSection>
	)
}
