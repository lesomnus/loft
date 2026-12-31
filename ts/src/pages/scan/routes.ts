import type { RouteObject } from 'react-router-dom'

import { Scan } from './scan.js'

export const routes: RouteObject[] = [
	{ path: '/scan', Component: Scan },
	{ path: '/scan/:code', Component: Scan },
]
