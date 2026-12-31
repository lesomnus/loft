import type { RouteObject } from 'react-router-dom'

import { KnownId } from '../../app/known-id.js'
import { AssetPage } from './asset.js'
import { Assets } from './assets.js'

export const routes: RouteObject[] = [
	{ path: '/assets', Component: Assets },
	{ Component: KnownId, children: [{ path: '/assets/:id', Component: AssetPage }] },
]
