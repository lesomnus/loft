/**
 * Example values for a view, which Nox Studio draws it with: nobody's, and all
 * made up. Every `*.view.tsx` has some, in the `examples.ts` beside it or in
 * the folder of its area, and `npm run check` fails on one that has none.
 * The app imports no `examples.ts`, so none of it is in what is built.
 *
 * @module
 */

import type { ComponentType } from 'react'

import type { AssetSearch } from './view.js'

/** By the view's file, from the folder the `examples.ts` is in: `./dialogs/move.view.tsx`. */
export type Examples = Record<`./${string}.view.tsx`, { props: Record<string, unknown> }>

/** The values `view` is drawn with, held to what it takes. */
export function example<P extends object>(_view: ComponentType<P>, props: P): { props: Record<string, unknown> } {
	return { props: props as Record<string, unknown> }
}

/** What a button does in an example. */
export const nothing = (): void => {}

/** What saving comes to in one: it worked. */
export const saved = async (): Promise<boolean> => true

/** What every dialog's view takes. */
export const dialog = { onSubmit: saved, onClose: nothing }

/** An asset to be found by typing. */
export const assetSearch: AssetSearch = {
	options: [{ value: '1', label: 'KT-001 촬영 키트' }],
	search: { results: [{ value: '1', label: 'KT-001 촬영 키트' }], onQueryChange: nothing },
}
