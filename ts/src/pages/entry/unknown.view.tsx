import { Alert, Button, Stack } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type UnknownViewProps = {
	why: string
	onRetry: () => void
}

/** When it could not be asked who is signed in. */
export default function UnknownView(props: UnknownViewProps): ReactNode {
	return (
		<Stack as="main" align="center" justify="center" minHeight="100dvh" padding="lg" background="canvas" color="text">
			<Stack width="fill" maxWidth={420} gap="lg">
				<Alert tone="danger">{props.why}</Alert>
				<Button variant="solid" onClick={props.onRetry}>
					다시 시도
				</Button>
			</Stack>
		</Stack>
	)
}
