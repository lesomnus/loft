// Every view has example values (src/app/example.ts): Nox Studio draws one
// that has none with no props, which fails. And every tab of a page is in
// `frames.ts`, by views there are: Studio says nothing of a key that names none.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

import { frames } from './frames.ts'

const src = fileURLToPath(new URL('../src', import.meta.url))
const views = readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.view.tsx'))

/** The nearest `examples.ts` at or above a view. */
function near(dir) {
	const at = join(dir, 'examples.ts')
	return existsSync(at) ? at : dir === src ? undefined : near(dirname(dir))
}

const none = views.filter((f) => {
	const at = near(dirname(join(src, f)))
	return at === undefined || !readFileSync(at, 'utf8').includes(`'./${relative(dirname(at), join(src, f))}':`)
})
for (const f of none) console.error(`src/${f}: no example values; add them to its area's examples.ts (docs/dev/ui.md)`)

const wrong = Object.entries(frames).flatMap(([key, tabs]) => {
	const [file, name] = key.split('#')
	const view = join(src, '..', file)
	if (!existsSync(view) || !readFileSync(view, 'utf8').includes(`export default function ${name}(`)) return [`${key}: no such view`]
	const shown = [...readFileSync(view.replace('.view.tsx', '.tsx'), 'utf8').matchAll(/\{ id: '(\w+)', label: /g)].map((m) => m[1])
	return [
		...shown.filter((id) => !(id in tabs)).map((id) => `${key}: nothing for the tab ${id}`),
		...Object.keys(tabs).filter((id) => !shown.includes(id)).map((id) => `${key}: the page has no tab ${id}`),
		...Object.values(tabs).flat().filter((v) => !existsSync(join(dirname(view), `${v}.view.tsx`))).map((v) => `${key}: no view ${v}`),
	]
})
for (const v of wrong) console.error(`studio/frames.ts: ${v}`)
if (none.length + wrong.length > 0) process.exit(1)
