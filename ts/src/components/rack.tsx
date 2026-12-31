/**
 * A rack as somebody standing before it sees it: its units from the top, and
 * what is installed in which. Loft's own, since nothing of Nox draws things
 * as high as they are.
 *
 * @module
 */

import { Button, LinkButton, Text } from '@lesomnus/nox'
import type { CSSProperties, ReactNode } from 'react'

import styles from './rack.module.css'

export type RackUnit = { from: number; to: number; asset?: { id: string; tag: string; name: string } }

export type RackProps = {
	/** From the top. A free unit is one of its own; a taken one is as many as what is in it takes. */
	units: RackUnit[]
	/** Not there for somebody who installs nothing. */
	onInstall?: (unit: number) => void
}

export function Rack(props: RackProps): ReactNode {
	return (
		<ol className={styles.rack} aria-label="랙">
			{props.units.map((u) => (
				<li key={u.from} className={`${styles.unit} ${u.asset === undefined ? '' : styles.taken}`} style={{ '--height': u.to - u.from + 1 } as CSSProperties}>
					<Text variant="caption">{u.from === u.to ? `U${u.from}` : `U${u.from}–${u.to}`}</Text>
					{u.asset !== undefined && (
						<LinkButton href={`/assets/${u.asset.id}`} variant="text">
							{u.asset.tag} {u.asset.name}
						</LinkButton>
					)}
					{u.asset === undefined && <span />}
					{u.asset === undefined && props.onInstall !== undefined && (
						<Button aria-label={`U${u.from}에 설치`} onClick={() => props.onInstall?.(u.from)}>
							설치
						</Button>
					)}
				</li>
			))}
		</ol>
	)
}
