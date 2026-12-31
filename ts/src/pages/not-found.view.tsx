import { ButtonAnchor, DetailPage, EmptyState } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type NotFoundViewProps = {
	/** What was looked for and is not there. */
	title: string
}

export default function NotFoundView(props: NotFoundViewProps): ReactNode {
	return (
		<DetailPage>
			<EmptyState
				title={props.title}
				titleAs="h1"
				description={
					<>
						주소가 잘렸거나 잘못 적혔을 수 있습니다.
						<br />
						목록에서 다시 찾아보세요.
					</>
				}
				actions={<ButtonAnchor href="/">대시보드로</ButtonAnchor>}
			/>
		</DetailPage>
	)
}
