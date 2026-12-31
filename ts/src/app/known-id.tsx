import type { ReactNode } from 'react'
import { Outlet, useParams } from 'react-router-dom'

import { knownId } from '../api.js'
import NotFoundView from '../pages/not-found.view.js'

/**
 * What a page of one thing is under, a layout route: its address has an
 * identifier (`:id`), and one that is none is said to be so rather than thrown
 * by the page that reads it.
 */
export function KnownId(): ReactNode {
	const { id } = useParams()
	if (id !== undefined && knownId(id) === '') return <NotFoundView title="잘못된 주소입니다." />
	return <Outlet />
}
