import { readFile } from 'node:fs/promises'

import { card, choose, expect, field, people, said, search, signIn, test, unique } from './loft.js'

test('an asset is registered, found, opened and moved, and its timeline says so', async ({ page }) => {
	const name = unique('e2e 의자')
	await signIn(page, people.assets.login)

	await page.getByRole('navigation', { name: '메뉴' }).getByRole('link', { name: '자산', exact: true }).click()
	await page.getByRole('button', { name: '+ 자산 등록' }).click()
	const add = page.getByRole('dialog')
	await field(add, '이름').fill(name)
	await choose(field(add, '위치'), '창고')
	await add.getByRole('button', { name: '등록', exact: true }).click()
	await said(page, '등록했습니다.')
	const head = page.getByRole('heading', { level: 1 })
	await expect(head).toContainText(name)
	// Left blank, the tag is made up for it.
	const tag = (await head.locator('code').innerText()).trim()
	expect(tag).not.toBe('')

	await page.getByRole('navigation', { name: '메뉴' }).getByRole('link', { name: '자산', exact: true }).click()
	await search(page, name)
	await page.getByRole('link', { name, exact: true }).click()
	await expect(head).toContainText(name)

	await page.getByRole('button', { name: '이동', exact: true }).click()
	const move = page.getByRole('dialog')
	await expect(move.getByRole('heading', { name: `${tag} 이동` })).toBeVisible()
	await choose(field(move, '공간'), '디자인팀 사무실')
	await field(move, '사유').fill('e2e: 자리를 옮김')
	await move.getByRole('button', { name: '이동', exact: true }).click()
	await said(page, '옮겼습니다.')

	// Where it is now, and on the timeline the placement that began, with why.
	await expect(card(page, '정보')).toContainText('디자인팀 사무실')
	await expect(page.getByRole('listitem').filter({ hasText: '디자인팀 사무실 안' })).toContainText('e2e: 자리를 옮김')
})

test('the register is exported as a CSV to read', async ({ page }, info) => {
	await signIn(page, people.exports.login)
	await page.goto(`/assets`)

	// It names people, so it says what for first, and the access record
	// keeps that (loft#136).
	await page.getByRole('button', { name: 'CSV로 내보내기' }).click()
	await field(page, '내려받는 이유').fill('e2e: 자산 실사')
	const download = page.waitForEvent('download')
	await page.getByRole('button', { name: '내려받기', exact: true }).click()
	const got = await download
	expect(got.suggestedFilename()).toMatch(/^loft-assets-\d{8}\.csv$/)

	// UTF-8 with the mark Excel reads it as UTF-8 by, the register's header
	// first and a row an asset after it.
	const file = info.outputPath('assets.csv')
	await got.saveAs(file)
	const lines = (await readFile(file)).toString('utf8').split('\n')
	expect(lines[0]).toMatch(/^\ufeff태그,이름,종류,.*,위치태그,사용자,/)
	expect(lines.length).toBeGreaterThan(2)

	// Who has each, by name and never by how they are reached: the demo
	// issued her a laptop and a monitor.
	expect(lines.filter((l) => l.includes(`,${people.exports.name},`)).length).toBeGreaterThan(0)
	expect(lines.join('\n')).not.toContain('@example.com')

	// And nothing reads one back: the sheet import is gone (design D34).
	await expect(page.getByRole('button', { name: '가져오기', exact: true })).toHaveCount(0)
})

test('a search too short to mean anything is not sent, and the page says why', async ({ page, as }) => {
	await signIn(page, people.assets.login)
	await page.goto(`/assets`)
	const box = page.getByPlaceholder('이름, 태그, 시리얼, 모델, 사용자', { exact: true })
	const rule = page.getByRole('note').filter({ hasText: '세 글자부터 찾습니다' })

	// Two Latin letters: the filters alone, and the rule beside the box.
	await box.fill('NB')
	await expect(rule).toBeVisible()
	await expect(box).toHaveAccessibleDescription(/두 글자부터, 그 밖의 글자는 세 글자부터/)
	await expect(page.getByRole('row').nth(1)).toBeVisible()

	// Long enough, it is a search, and the rule goes.
	await box.fill('NB-052')
	await expect(rule).toHaveCount(0)
	await expect(page.getByRole('row').filter({ hasText: 'NB-052' }).first()).toBeVisible()

	// Two letters of Hangul are a search.
	await box.fill('창고')
	await expect(rule).toHaveCount(0)

	// A picker asks nothing until it is long enough, and says so.
	const desk = await as(people.custody.login)
	await desk.goto(`/custody`)
	await desk.getByRole('button', { name: '+ 지급·대여' }).click()
	const give = desk.getByRole('dialog')
	await field(give, '자산 추가').click()
	const picker = give.getByRole('combobox', { name: '자산 추가 검색', exact: true })
	await picker.fill('N')
	await expect(give.getByRole('listbox')).toContainText('세 글자부터 찾습니다')
	await expect(give.getByRole('option', { name: /^NB-/ })).toHaveCount(0)
	await picker.fill('NB-052')
	await expect(give.getByRole('option', { name: /^NB-052 / })).toBeVisible()
	await expect(give.getByRole('listbox')).not.toContainText('세 글자부터 찾습니다')
})

test('a row being pressed stays where it is until it is let go, whatever arrives', async ({ page }) => {
	await signIn(page, people.assets.login)
	// The search is answered when the test says so.
	let answer = (): void => {}
	const held = new Promise<void>((done) => (answer = done))
	await page.goto('/assets')
	const row = page.getByRole('link', { name: '이하은 모니터', exact: true })
	await expect(row).toBeVisible()
	await page.route('**/loft.AssetService/Search', async (r) => {
		if (!(r.request().postData() ?? '').includes('MN-002')) return r.continue()
		await held
		await r.continue()
	})
	const asked = page.waitForRequest((r) => (r.postData() ?? '').includes('MN-002'))
	await page.getByPlaceholder('이름, 태그, 시리얼, 모델, 사용자', { exact: true }).fill('MN-002')
	await asked

	await row.hover()
	const before = await row.boundingBox()
	await page.mouse.down()
	const answered = page.waitForResponse((r) => (r.request().postData() ?? '').includes('MN-002'))
	answer()
	await (await answered).finished()
	await page.waitForTimeout(200)
	expect(await row.boundingBox()).toEqual(before)
	await page.mouse.up()
	await expect(page.getByRole('heading', { level: 1 })).toContainText('이하은 모니터')
})

test('an address whose identifier is none is said to be wrong, on every page of one thing', async ({ page }) => {
	await signIn(page, people.assets.login)
	for (const at of ['/assets/1', '/custody/1', '/counts/1']) {
		await page.goto(at)
		await expect(page.getByRole('heading', { level: 1 }), at).toHaveText('잘못된 주소입니다.')
	}
	// And a filter that names nothing is none, where it is one of a list.
	await page.goto('/assets?type=1&within=x&page=y')
	await expect(page.getByRole('row').nth(1)).toBeVisible()
	await page.goto('/reservations?resource=1')
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('예약')
})

test.describe('on a phone', () => {
	test.use({ viewport: { width: 360, height: 760 } })

	test('an asset is reached from the menu, and nothing on the way scrolls sideways', async ({ page }) => {
		await signIn(page, people.assets.login)
		const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
		await fits()
		await page.getByRole('button', { name: '메뉴', exact: true }).click()
		await page.getByRole('navigation', { name: '메뉴' }).getByRole('link', { name: '자산', exact: true }).click()
		await expect(page.getByRole('dialog')).toHaveCount(0)
		await search(page, 'PJ-001')
		await fits()
		// Its row is a list's: its name, and what the columns of a wider screen
		// say on a line under it.
		// Its columns' names are for a screen reader alone.
		expect((await page.getByRole('columnheader', { name: '위치', exact: true }).boundingBox())?.width).toBeLessThanOrEqual(1)
		await page.getByRole('link', { name: '빔프로젝터 1', exact: true }).click()
		await expect(page.locator('h1 code')).toHaveText('PJ-001')
		await fits()
	})
})
