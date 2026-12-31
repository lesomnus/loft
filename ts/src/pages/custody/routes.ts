import type { RouteObject } from 'react-router-dom'

import { KnownId } from '../../app/known-id.js'
import { Custodies } from './custodies.js'
import { CustodyPage } from './custody.js'

export const routes: RouteObject[] = [
	{ path: '/custody', Component: Custodies },
	{ Component: KnownId, children: [{ path: '/custody/:id', Component: CustodyPage }] },
]
