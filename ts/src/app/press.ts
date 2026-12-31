/**
 * What is under a finger stays there: a press is lost when the row it began on
 * has moved by the time it ends, since the browser clicks only what both are
 * on. So what an answer would redraw waits while something is pressed, for as
 * long as a press takes and no longer than a second -- one that never ends, as
 * of a scrollbar's in some browsers, holds nothing back for good.
 *
 * `useRpc` and `useDebounced` go through it, and so does every page.
 *
 * @module
 */

const longest = 1000

let pressed = false
let timer: ReturnType<typeof setTimeout> | undefined
let waiting: (() => void)[] = []

function over(): void {
	clearTimeout(timer)
	pressed = false
	const fs = waiting
	waiting = []
	for (const f of fs) f()
}

function end(): void {
	if (!pressed) return
	clearTimeout(timer)
	// The click comes after the press is over, and on a touch screen not at once.
	timer = setTimeout(over, 50)
}

addEventListener(
	'pointerdown',
	() => {
		clearTimeout(timer)
		pressed = true
		timer = setTimeout(over, longest)
	},
	true,
)
addEventListener('pointerup', end, true)
addEventListener('pointercancel', end, true)
addEventListener('dragend', end, true)
addEventListener('blur', end)

/** Does `f` now, or once nothing is pressed. */
export function whenReleased(f: () => void): void {
	if (pressed) waiting.push(f)
	else f()
}
