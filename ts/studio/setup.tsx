/**
 * What Nox Studio draws Loft's screens in: the providers of the app itself,
 * the example values every area keeps for its views (`examples.ts`), and for a
 * page, which reads and writes, a loft: one in the page itself (`sandbox.ts`),
 * or the one `LOFT_ADDR` names, signed in to once on the canvas.
 *
 * @module
 */

import { defineSetup } from '@lesomnus/nox-studio'
import { ScreenRouter } from '@lesomnus/nox-studio/react-router'
import { createElement, Fragment, type ComponentType, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'

import '../gen/domains.js'
import type { Examples } from '../src/app/example.js'
import { Providers } from '../src/app/providers.js'
import { frames } from './frames.js'
import { Around, Live } from './live.js'

const areas = import.meta.glob<Examples>('../src/**/examples.ts', { eager: true, import: 'examples' })
const tabs = import.meta.glob<ComponentType>('../src/pages/*/tabs/*.view.tsx', { eager: true, import: 'default' })

/** What a frame of `frames.ts` has in it: the tab its address names, drawn with its example values. */
function Tab(props: { area: string; views: Record<string, string[]> }): ReactNode {
	const [sp] = useSearchParams()
	const shown = props.views[sp.get('tab') ?? ''] ?? Object.values(props.views)[0]
	return shown.map((v) => (
		<Fragment key={v}>{createElement(tabs[`${props.area}/${v}.view.tsx`], areas[`${props.area}/examples.ts`][`./${v}.view.tsx`].props)}</Fragment>
	))
}

export default defineSetup({
	wrapper: ({ children, place }) => (
		<Providers>
			{place.route ? (
				// Around the router, and so kept from one page to the next: who is
				// signed in and the catalog are asked once. Another `?as=` is
				// another query, for which Studio starts all of this anew.
				<Live address={place.path}>
					<ScreenRouter place={place}>{children}</ScreenRouter>
				</Live>
			) : (
				<ScreenRouter place={place}>{children}</ScreenRouter>
			)}
		</Providers>
	),
	shell: ({ children, place }) => (place.route ? <Around>{children}</Around> : children),
	// `../src/pages/assets/examples.ts` and `./asset.view.tsx` are `src/pages/assets/asset.view.tsx`.
	screens: Object.fromEntries(
		Object.entries(areas).flatMap(([at, vs]) => Object.entries(vs).map(([view, v]) => [at.replace(/^\.\.\/|examples\.ts$/g, '') + view.slice(2), v])),
	),
	// What a page put into a frame is there until Studio is loaded again.
	componentExamples: Object.fromEntries(
		Object.entries(frames).map(([key, views]) => [key, { children: <Tab area={`../${key.slice(0, key.lastIndexOf('/'))}`} views={views} /> }]),
	),
})
