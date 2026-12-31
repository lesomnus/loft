// Every view has example values (src/app/example.ts): Nox Studio draws one
// that has none with no props, which fails.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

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
if (none.length > 0) process.exit(1)
