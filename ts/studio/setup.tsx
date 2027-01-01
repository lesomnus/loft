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

import '../gen/domains.js'
import type { Examples } from '../src/app/example.js'
import { Providers } from '../src/app/providers.js'
import { Around, Live } from './live.js'

const areas = import.meta.glob<Examples>('../src/**/examples.ts', { eager: true, import: 'examples' })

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
})
