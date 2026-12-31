/**
 * Which page is where: each area of `pages/` says its own, in its `routes.ts`,
 * and nothing here names one.
 *
 * @module
 */

import type { ReactNode } from 'react'
import { BrowserRouter, Navigate, Outlet, useRoutes, type RouteObject } from 'react-router-dom'

import { CatalogProvider } from '../catalog.js'
import { SessionProvider, type Session } from '../session.js'
import { Shell } from './shell.js'

/** What an area's `routes.ts` has: its pages in the frame, and those with none around them. */
type Area = { routes?: RouteObject[]; bare?: RouteObject[] }

const areas = Object.values(import.meta.glob<Area>('../pages/*/routes.ts', { eager: true }))

const all: RouteObject[] = [
	...areas.flatMap((a) => a.bare ?? []),
	{
		element: (
			<Shell>
				<Outlet />
			</Shell>
		),
		children: areas.flatMap((a) => a.routes ?? []),
	},
	{ path: '*', element: <Navigate to="/" replace /> },
]

function Pages(): ReactNode {
	return useRoutes(all)
}

export function App(props: { session: Session; onSignOut: () => void }): ReactNode {
	// The page is the one workspace the deployment serves (D85): every route
	// is at the root.
	return (
		<SessionProvider session={props.session} signOut={props.onSignOut}>
			<BrowserRouter>
				<CatalogProvider>
					<Pages />
				</CatalogProvider>
			</BrowserRouter>
		</SessionProvider>
	)
}
