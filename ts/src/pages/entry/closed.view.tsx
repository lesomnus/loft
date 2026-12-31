import { Button, Stack, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type ClosedViewProps = {
	workspace: string
	/** The day it was closed, and the one after which all of it goes. */
	closed: string
	destroyed: string
	onSignOut: () => void
}

/** A closed workspace: what anybody in it is told, and the way out. */
export default function ClosedView(props: ClosedViewProps): ReactNode {
	return (
		<Stack as="main" align="center" justify="center" minHeight="100dvh" padding="lg" background="canvas" color="text">
			<Stack width="fill" maxWidth={420} gap="lg" padding="xl" radius="xl" background="surface">
				<Text as="h1" variant="heading">
					{props.workspace} — 닫힌 워크스페이스
				</Text>
				<Text as="p">{props.closed}에 닫혔습니다. 다시 열거나 데이터를 받으려면 운영자에게 문의하세요.</Text>
				<Text as="p" variant="muted">
					복구하지 않으면 {props.destroyed} 이후 이 워크스페이스의 모든 데이터가 지워집니다.
				</Text>
				<Stack direction="row" justify="end">
					<Button variant="outline" onClick={props.onSignOut}>로그아웃</Button>
				</Stack>
			</Stack>
		</Stack>
	)
}
