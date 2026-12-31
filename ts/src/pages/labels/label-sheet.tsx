/**
 * Labels as they are printed: the QR, and beside it the tag, the name and the
 * code to be typed. Loft's own, since it is paper and not a screen: Nox has
 * nothing that is so many millimetres wide, nor a page that prints without
 * what is around it.
 *
 * @module
 */

import type { ReactNode } from 'react'

import styles from './label-sheet.module.css'

export type LabelSize = 's' | 'm' | 'l'

export type PrintedLabel = {
	id: string
	/** The QR, as an image's address. */
	qr: string
	/** Empty for one that is on nothing yet. */
	tag: string
	name: string
	/** What is typed where there is no camera, and whose it is. */
	code: string
}

export type LabelSheetProps = {
	labels: PrintedLabel[]
	size: LabelSize
	/** What is above the sheet on the screen, and not printed. */
	children?: ReactNode
}

export function LabelSheet(props: LabelSheetProps): ReactNode {
	return (
		<main className={styles.page}>
			<div className={styles.bar}>{props.children}</div>
			<ul className={styles.sheet} aria-label="라벨">
				{props.labels.map((l) => (
					<li key={l.id} className={`${styles.label} ${styles[props.size]}`}>
						<img src={l.qr} alt="" />
						<div className={styles.text}>
							<strong>{l.tag}</strong>
							<span>{l.name}</span>
							<small>{l.code}</small>
						</div>
					</li>
				))}
			</ul>
		</main>
	)
}
