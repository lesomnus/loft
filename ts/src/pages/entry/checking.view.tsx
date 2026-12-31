import { Spinner, Stack } from '@lesomnus/nox'
import type { ReactNode } from 'react'

/** While it is asked who is signed in. */
export default function CheckingView(): ReactNode {
	return (
		<Stack as="main" align="center" justify="center" minHeight="100dvh" background="canvas" color="text" aria-busy="true">
			<Spinner>불러오는 중…</Spinner>
		</Stack>
	)
}
