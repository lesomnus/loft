import type { RouteObject } from 'react-router-dom'

import { Notifications } from './notifications.js'

export const routes: RouteObject[] = [{ path: '/notifications', Component: Notifications }]
