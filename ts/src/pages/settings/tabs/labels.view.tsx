/**
 * Where the workspace's labels print: with this deployment's own address and
 * a code that is one in the whole deployment (D28, D82).
 *
 * @module
 */

import { ButtonAnchor, SettingSection, Stack, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type LabelsViewProps = {
	/** The sheet of labels nothing is bound to yet. */
	print: string
}

export default function LabelsView(props: LabelsViewProps): ReactNode {
	return (
		<SettingSection title="라벨" description="코드는 서비스 전체에서 하나뿐입니다. 카메라가 읽지 못할 때는 라벨 아래의 코드(예: 7K3M-Q9TX)를 스캔 화면에 입력하세요.">
			<Text as="p">
				새 라벨은 이 서비스의 주소(<code>/l/코드</code>)로 인쇄됩니다.
			</Text>
			<Stack direction="row">
				<ButtonAnchor variant="outline" href={props.print}>빈 라벨 24장 인쇄</ButtonAnchor>
			</Stack>
		</SettingSection>
	)
}
