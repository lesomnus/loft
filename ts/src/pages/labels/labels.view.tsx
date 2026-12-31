/**
 * A sheet of labels, before it is printed: how many, how large, and the
 * button. There is no frame around it.
 *
 * @module
 */

import { Alert, Box, Button, ButtonAnchor, FormField, Skeleton, Stack, Text } from '@lesomnus/nox'
import type { MouseEventHandler, ReactNode } from 'react'

import type { Loaded } from '../../app/view.js'
import { LabelSheet, type LabelSize, type PrintedLabel } from './label-sheet.js'

export type LabelsViewProps = {
	labels: Loaded<PrintedLabel[]>
	/** Where the address in the QR leads. */
	host: string
	size: LabelSize
	onSize: (v: LabelSize) => void
	onPrint: () => void
	/** Every press, for the app to follow its own links. */
	onClick?: MouseEventHandler
}

const sizes: { value: LabelSize; label: string }[] = [
	{ value: 's', label: '작게 (40×20mm)' },
	{ value: 'm', label: '보통 (50×30mm)' },
	{ value: 'l', label: '크게 (70×40mm)' },
]

export default function LabelsView(props: LabelsViewProps): ReactNode {
	const { labels } = props
	return (
		<Box background="canvas" color="text" onClick={props.onClick}>
			<LabelSheet labels={labels.data ?? []} size={props.size}>
				<Stack gap="md">
					<Stack direction="row" wrap align="end" gap="md">
						<Stack paddingY="xs">
							<ButtonAnchor href="/assets">
								← 돌아가기
							</ButtonAnchor>
						</Stack>
						{labels.data !== undefined && (
							<Stack paddingY="sm">
								<Text>
									라벨 {labels.data.length}장 · {props.host}
								</Text>
							</Stack>
						)}
						<FormField label="크기" width={180}>
							<select value={props.size} onChange={(e) => props.onSize(e.target.value as LabelSize)}>
								{sizes.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label}
									</option>
								))}
							</select>
						</FormField>
						<Button variant="solid" disabled={labels.data === undefined} onClick={props.onPrint} size="large">
							인쇄
						</Button>
					</Stack>
					{labels.error !== undefined && <Alert tone="danger">{labels.error}</Alert>}
					{labels.data === undefined && labels.error === undefined && <Skeleton variant="rect" height={160} />}
				</Stack>
			</LabelSheet>
		</Box>
	)
}
