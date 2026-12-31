/**
 * What the frame says above every page while the billing is not in order.
 *
 * @module
 */

import { Alert, Box, ButtonAnchor } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type BannerViewProps = {
	/** `warning` holds the workspace to nothing yet, and is not said over what somebody is doing. */
	tone: 'danger' | 'warning'
	title: string
	text: string
	/** Where to settle it, for whoever may. */
	go?: { href: string; label: string }
	/** What somebody who may not is to do. */
	ask?: string
}

export default function BannerView(props: BannerViewProps): ReactNode {
	return (
		<Box padding="sm">
			<Alert
				tone={props.tone}
				role={props.tone === 'danger' ? 'alert' : 'status'}
				title={props.title}
				actions={
					props.go !== undefined ? (
						<ButtonAnchor href={props.go.href}>
							{props.go.label}
						</ButtonAnchor>
					) : (
						props.ask
					)
				}
			>
				{props.text}
			</Alert>
		</Box>
	)
}
