import type { Custody } from '../../../gen/loft/custody_pb.js'
import { dateOf } from '../../api.js'
import { mark, type Mark } from '../../app/view.js'
import { custodyWord } from '../../words.js'

/** Out past when it is due back. */
export function isLate(x: Custody): boolean {
	return x.status === 'open' && (dateOf(x.dateDue)?.getTime() ?? Infinity) < Date.now()
}

/** How a hand-over is, as a badge says it. */
export function stateOf(x: Custody): Mark {
	return isLate(x) ? { word: '연체', tone: 'danger' } : mark(custodyWord, x.status)
}
