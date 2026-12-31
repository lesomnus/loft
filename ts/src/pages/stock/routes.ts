import type { RouteObject } from 'react-router-dom'

import { Stocks } from './stock.js'

export const routes: RouteObject[] = [{ path: '/stock', Component: Stocks }]
