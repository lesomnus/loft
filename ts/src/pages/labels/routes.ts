import type { RouteObject } from 'react-router-dom'

import { LabelsPage } from './labels.js'

/** With no frame around it: it is a sheet to print. */
export const bare: RouteObject[] = [{ path: '/labels/print', Component: LabelsPage }]
