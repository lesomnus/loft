import { Alert, Section, SectionHeading, Skeleton, Stack, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded } from '../../../app/view.js'
import { Rack, type RackUnit } from '../../../components/rack.js'

export type RackViewProps = {
	/** How many units it has. */
	size: number
	rack: Loaded<{
		units: RackUnit[]
		/** How much is taken, in a sentence. */
		used: string
		/** The tags of what is in it at no unit. */
		loose: string[]
	}>
	onInstall?: (unit: number) => void
}

export default function RackView(props: RackViewProps): ReactNode {
	const { rack } = props
	return (
		<Section>
			<SectionHeading title={`랙 배치도 · ${props.size}U`} actions={<Text variant="caption">{rack.data?.used}</Text>} />
			<Stack gap="md">
				{rack.error !== undefined && <Alert tone="danger">{rack.error}</Alert>}
				{rack.data === undefined && rack.error === undefined && <Skeleton variant="rect" height={480} />}
				{rack.data !== undefined && <Rack units={rack.data.units} onInstall={props.onInstall} />}
				{rack.data !== undefined && rack.data.loose.length > 0 && <Text variant="caption">U 위치 없이 들어 있는 것: {rack.data.loose.join(', ')}</Text>}
			</Stack>
		</Section>
	)
}
