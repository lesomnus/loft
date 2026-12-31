/**
 * What a view is told: plain values, and nothing of a call, a message or the
 * catalog. A page reads and turns what it read into these; its view draws
 * them, in the app and in Nox Studio alike.
 *
 * @module
 */

import { errorText } from '../api.js'
import { tone, word } from '../words.js'

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

/** A word about a state, and what it is drawn in. */
export type Mark = { word: string; tone: Tone }

/** One of a few to choose. */
export type Option = { value: string; label: string }

/**
 * An asset to be found by typing, as Nox's SearchChoice takes it: what is
 * chosen, what was found, and what is typed.
 */
export type AssetSearch = {
	options: Option[]
	search: { results: Option[]; /** Why nothing is looked for yet. */ hint?: string; onQueryChange: (q: string) => void }
	loading?: boolean
}

/** What is on its way (neither), what came, or why it did not. */
export type Loaded<T> = { data?: T; error?: string }

const tones: Record<ReturnType<typeof tone>, Tone> = { ok: 'success', warn: 'warning', bad: 'danger', mute: 'neutral', info: 'info' }

/** A value the server keeps, as a badge says it. */
export function mark(words: Record<string, string>, v: string): Mark {
	return { word: word(words, v), tone: tones[tone(v)] }
}

/** A table of words as the options of a choice. */
export function optionsOf(words: Record<string, string>): Option[] {
	return Object.entries(words).map(([value, label]) => ({ value, label }))
}

/** What a read (`useRpc`) came to, turned into what a view draws. */
export function loaded<T, V>(q: { state: string; data: T | undefined; error: unknown }, f: (v: T) => V): Loaded<V> {
	if (q.data !== undefined) return { data: f(q.data) }
	if (q.state === 'error') return { error: errorText(q.error) }
	return {}
}
