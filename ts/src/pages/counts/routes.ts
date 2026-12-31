import type { RouteObject } from 'react-router-dom'

import { KnownId } from '../../app/known-id.js'
import { CountPage } from './count.js'
import { Counts } from './counts.js'

export const routes: RouteObject[] = [
	{ path: '/counts', Component: Counts },
	{ Component: KnownId, children: [{ path: '/counts/:id', Component: CountPage }] },
]
