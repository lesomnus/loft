/**
 * Finding an asset by what is stuck on it: the camera, and under it, where a
 * thumb is on a phone, a field for what is printed there.
 *
 * @module
 */

import { Alert, Button, Container, DetailPage, FormField, PageHeader, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

export type ScanViewProps = {
	/** What was scanned or typed is being looked up. */
	busy?: boolean
	/** Why nothing was opened for it. */
	error?: string
	onFind: (code: string) => void
	/** The camera. */
	children?: ReactNode
}

export default function ScanView(props: ScanViewProps): ReactNode {
	const [text, setText] = useState('')
	return (
		<DetailPage scrollbarLabel="스캔 스크롤" aria-busy={props.busy}>
			<Container maxWidth={560} gutter={0}>
				<Stack gap="md" paddingTop="md">
					<PageHeader title="스캔" description="QR 라벨이나 바코드를 비추면 그 자산이 열립니다. 태그를 입력해도 됩니다." />
					{props.children}
					{props.error !== undefined && <Alert tone="danger">{props.error}</Alert>}
					<form
						onSubmit={(e) => {
							e.preventDefault()
							props.onFind(text)
						}}
					>
						<Stack direction="row" align="end" gap="sm">
							<FormField label="태그 또는 라벨 주소" width="fill">
								<input value={text} onChange={(e) => setText(e.target.value)} placeholder="태그 또는 라벨 주소" autoFocus autoCapitalize="characters" autoComplete="off" enterKeyHint="search" />
							</FormField>
							<Button type="submit" variant="solid" loading={props.busy} size="large">
								찾기
							</Button>
						</Stack>
					</form>
				</Stack>
			</Container>
		</DetailPage>
	)
}
