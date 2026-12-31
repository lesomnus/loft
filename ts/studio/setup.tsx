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
			<ScreenRouter place={place}>{place.route ? <Live address={place.path}>{children}</Live> : children}</ScreenRouter>
		</Providers>
	),
	shell: ({ children, place }) => (place.route ? <Around>{children}</Around> : children),
	// `../src/pages/assets/examples.ts` and `./asset.view.tsx` are `src/pages/assets/asset.view.tsx`.
	screens: Object.fromEntries(
		Object.entries(areas).flatMap(([at, vs]) => Object.entries(vs).map(([view, v]) => [at.replace(/^\.\.\/|examples\.ts$/g, '') + view.slice(2), v])),
	),
})
