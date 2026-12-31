import type { RouteObject } from 'react-router-dom'

import { Reservations } from './reservations.js'

export const routes: RouteObject[] = [{ path: '/reservations', Component: Reservations }]
