/**
 * Going through a list the server reads a page at a time, saying only where
 * the next one begins: what its Pagination is told, and what the page asks for.
 *
 * @module
 */

import { useState } from 'react'

export type Cursor = {
	/** Where the page asked for begins: empty for the first. */
	after: string
	/** From 0. */
	page: number
	/** To the page before, or on to where the last answer said the next begins. */
	goTo: (page: number, next: string) => void
	/** Back to the first: what is asked for is another list. */
	reset: () => void
}

export function useCursor(): Cursor {
	// Where each page read so far began, the first at the start.
	const [pages, setPages] = useState([''])
	const page = pages.length - 1
	return {
		after: pages[page] ?? '',
		page,
		goTo: (to, next) => setPages(to < page ? pages.slice(0, to + 1) : [...pages, next]),
		reset: () => setPages(['']),
	}
}
