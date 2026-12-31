// Pictures of pages at the three widths and in both themes, to be looked at
// (docs/dev/ui.md). It fails on a page that is wider than the screen, and says
// what the browser complained of.
//
//   node e2e/shots.mjs http://127.0.0.1:PORT LOGIN DIR NAME=/path ...
//
// LOGIN is one of the demo's people, or `owner`; `-` is nobody signed in.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

import { chromium } from '@playwright/test'

const [base, login, dir, ...pages] = process.argv.slice(2)
if (base === undefined || login === undefined || dir === undefined || pages.length === 0) {
	console.error('usage: node e2e/shots.mjs http://127.0.0.1:PORT LOGIN DIR NAME=/path ...')
	process.exit(2)
}
mkdirSync(dir, { recursive: true })

/**
 * Waits for what is drawn to be all of it: something is, nothing in it is on
 * its way, and for half a second nothing changed. Not for the network to be
 * quiet, which it never is: a page keeps the stream open that tells it what
 * others did.
 */
async function still(page) {
	await page.waitForFunction(() => {
		const html = document.body.innerHTML
		const busy = document.querySelector('[aria-busy="true"], [role="status"] canvas') !== null
		if (window.was !== html || busy || document.body.innerText.trim() === '') {
			window.was = html
			window.since = performance.now()
		}
		return performance.now() - window.since > 500
	})
}

// In Korean, as the browsers of the people who use it are: a date field is
// written in the browser's language and not in the page's.
const browser = await chromium.launch({ env: { ...process.env, LANGUAGE: 'ko' } })
let wrong = 0
for (const theme of ['light', 'dark']) {
	for (const [width, height] of [
		[360, 760],
		[768, 1024],
		[1280, 860],
	]) {
		const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, locale: 'ko-KR', timezoneId: 'Asia/Seoul', serviceWorkers: 'block', hasTouch: width === 360 })
		if (login !== '-') {
			const res = await context.request.post(`${base}/session`, { data: { login, password: login === 'owner' ? 'owner-pass-1234' : 'demo1234' } })
			if (res.status() !== 204) throw new Error(`${login} is not let in: ${res.status()}`)
		}
		const page = await context.newPage()
		let name = ''
		const say = (text) => console.log(`${name} ${width} ${theme}: ${text.slice(0, 300)}`)
		page.on('pageerror', (e) => say(e.message))
		page.on('console', (m) => {
			if (m.type() === 'error' || m.text().includes('Content Security Policy')) say(m.text())
		})
		for (const v of pages) {
			const at = v.indexOf('=')
			name = v.slice(0, at)
			await page.goto(base + v.slice(at + 1))
			await still(page)
			const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
			if (wide > 0) {
				wrong++
				say(`the page is ${wide}px wider than the screen`)
			}
			await page.screenshot({ path: join(dir, `${name}-${width}-${theme}.png`) })
		}
		await context.close()
	}
}
await browser.close()
process.exit(wrong > 0 ? 1 : 0)
