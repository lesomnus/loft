/**
 * Where the workspace's labels print: with this deployment's own address and
 * a code that is one in the whole deployment (D28, D82).
 *
 * @module
 */

import { ButtonAnchor, EmptyState, Icon, Section, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type LabelsViewProps = {
	/** The sheet of labels nothing is bound to yet. */
	print: string
}

export default function LabelsView(props: LabelsViewProps): ReactNode {
	return (
		<Section aria-label="라벨">
			<EmptyState
				icon={<Icon name="asset" />}
				titleAs="h2"
				title="라벨을 미리 인쇄해 두세요"
				description="빈 라벨을 붙이고 스캔하면 그 자리에서 자산과 이어집니다. 카메라가 읽지 못하면 라벨에 적힌 코드를 입력하세요. 예:&nbsp;7K3M-Q9TX"
				actions={
					<>
						<ButtonAnchor variant="solid" href={props.print}>
							빈 라벨 24장 인쇄
						</ButtonAnchor>
						<ButtonAnchor variant="outline" href="/scan">
							스캔 화면 열기
						</ButtonAnchor>
					</>
				}
			/>
			<Text as="p" variant="caption" align="center">
				코드는 서비스 전체에서 하나뿐이고, 이 서비스의 주소(<code>/l/코드</code>)로 인쇄됩니다.
			</Text>
		</Section>
	)
}
