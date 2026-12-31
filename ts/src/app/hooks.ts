/**
 * What the pages do the same way and draw nothing for.
 *
 * @module
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type MouseEvent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { knownId } from '../api.js'
import { whenReleased } from './press.js'

/** A value that settles a moment after it stops changing, for a search box. */
export function useDebounced<T>(v: T, ms = 250): T {
	const [d, setD] = useState(v)
	useEffect(() => {
		let live = true
		const t = setTimeout(() => whenReleased(() => live && setD(v)), ms)
		return () => {
			live = false
			clearTimeout(t)
		}
	}, [v, ms])
	return d
}

/** Where a phone's page begins: the menu is a drawer, and records are rows and not columns (`shell.module.css`). */
const narrow = '(width < 800px)'

/** Whether the screen is a phone's, for a page whose records are a table on a wide one. */
export function useNarrow(): boolean {
	return useSyncExternalStore(
		(f) => {
			const m = matchMedia(narrow)
			m.addEventListener('change', f)
			return () => m.removeEventListener('change', f)
		},
		() => matchMedia(narrow).matches,
		() => false,
	)
}

/** The text of a table whose rows are a list on a phone (`collapseAt`): Nox's is as small as in its columns. */
export const phoneRows = { '--ui-table-font-size': '13px', '--ui-table-link-font-size': '16px' } as CSSProperties

/** What a list is narrowed by, and which page of it is drawn, as the address has them. */
export type Address = {
	/** A filter as it is written, and empty for none. */
	get: (name: string) => string
	/** One that names a row by its identifier: empty for one that is none, which anybody may have typed. */
	id: (name: string) => string
	/** Changes filters, an empty one being taken out, and goes back to the first page. */
	set: (values: Record<string, string>) => void
	/** From 0. */
	page: number
	goTo: (page: number) => void
}

/**
 * The address of a list: its filters replace it, and its pages are gone back
 * through. A list is still drawn for a moment after somebody pressed a link in
 * it, and a search that settles then would write the list's address over the
 * one they went to: so nothing is written once the browser is elsewhere.
 */
export function useAddress(): Address {
	const [sp, write] = useSearchParams()
	const { pathname } = useLocation()
	const here = useRef('')
	useLayoutEffect(() => {
		here.current = window.location.pathname
	}, [pathname])
	const setSp: typeof write = (to, opts) => {
		if (window.location.pathname === here.current) write(to, opts)
	}
	const page = Number(sp.get('page') ?? '0')
	return {
		get: (name) => sp.get(name) ?? '',
		id: (name) => knownId(sp.get(name)),
		set: (values) =>
			setSp(
				(was) => {
					const n = new URLSearchParams(was)
					for (const [k, v] of Object.entries(values)) {
						if (v === '') n.delete(k)
						else n.set(k, v)
					}
					n.delete('page')
					return n
				},
				{ replace: true },
			),
		page: Number.isSafeInteger(page) && page > 0 ? page : 0,
		goTo: (to) =>
			setSp((was) => {
				const n = new URLSearchParams(was)
				if (to === 0) n.delete('page')
				else n.set('page', String(to))
				return n
			}),
	}
}

/** A list the server answers whole, cut into pages here: what its Pagination is told, and the rows of this one. */
export function usePages<T>(rows: T[], size = 50): { rows: T[]; page: number; pages: number; onPage: (page: number) => void } {
	const [at, setAt] = useState(0)
	const pages = Math.max(1, Math.ceil(rows.length / size))
	const page = Math.min(at, pages - 1)
	return { rows: rows.slice(page * size, (page + 1) * size), page, pages, onPage: setAt }
}

/** What the server answers itself, and no page of the app does. */
const servers = /^\/(files|l|oidc|session|sso)(\/|$)/

/**
 * Follows a link of the app's without loading the page again. The frame hears
 * every press in it, so a view writes `href` and nothing else, and draws the
 * same with no router around it -- as Nox Studio does. A press that asks for
 * another tab, and a link that leaves the app, are the browser's.
 */
export function useAppLinks(): (e: MouseEvent) => void {
	const go = useNavigate()
	return useCallback(
		(e: MouseEvent) => {
			if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
			const a = (e.target as Element).closest?.('a[href]') as HTMLAnchorElement | null
			if (a === null || (a.target !== '' && a.target !== '_self') || a.hasAttribute('download')) return
			const to = new URL(a.href)
			if (to.origin !== location.origin || servers.test(to.pathname)) return
			e.preventDefault()
			go(to.pathname + to.search + to.hash)
		},
		[go],
	)
}

/**
 * A Nox Dialog that is there only while it is open: open from the start, and
 * let go of (`onClose`) once it has left the screen. `closeTo` closes it for
 * what comes after it, which is called in the place of `onClose`: one dialog
 * after the other and never two, so that the next gives the focus back to what
 * opened the first.
 */
export function useDialog(onClose: () => void): {
	dialog: { open: boolean; onClose: () => void; onClosed: () => void }
	close: () => void
	closeTo: (next: () => void) => void
} {
	const [open, setOpen] = useState(true)
	const next = useRef<() => void>(undefined)
	const close = () => setOpen(false)
	return {
		dialog: { open, onClose: close, onClosed: () => (next.current ?? onClose)() },
		close,
		closeTo: (f) => {
			next.current = f
			close()
		},
	}
}

/**
 * A form in a Nox Dialog that is there only while it is open: open from the
 * start, pressed while its write is in flight, closed when that worked, and
 * let go of (`onClose`) once it has left the screen. `onSubmit` answers false
 * for a write that did not work, which leaves the dialog and what is in it.
 */
export function useDialogForm(props: { onSubmit: () => Promise<boolean>; onClose: () => void }): {
	dialog: { open: boolean; onClose: () => void; onClosed: () => void }
	busy: boolean
	close: () => void
	submit: (e: FormEvent) => void
} {
	const { dialog, close } = useDialog(props.onClose)
	const [busy, setBusy] = useState(false)
	return {
		dialog,
		busy,
		close,
		submit: (e) => {
			e.preventDefault()
			if (busy) return
			setBusy(true)
			props
				.onSubmit()
				.then((ok) => {
					if (ok) close()
				})
				.finally(() => setBusy(false))
		},
	}
}
