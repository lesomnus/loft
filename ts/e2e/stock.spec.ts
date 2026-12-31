import type { Locator, Page } from '@playwright/test'

import { choose, expect, field, owner, rpc, said, signIn, test, unique } from './loft.js'

// 재고: a stock is counted anew, some of it is moved elsewhere, and some made
// assets of. Making one, using it and receiving it are in purchases.spec.ts.

test('a stock is adjusted, and moved in part to another place', async ({ page }) => {
	const name = unique('e2e 마우스')
	await signIn(page, owner.login, owner.password)
	await keep(page, name, '개발팀 사무실')
	await page.getByRole('navigation', { name: '메뉴' }).getByRole('link', { name: '재고', exact: true }).click()
	const here = page.getByRole('row').filter({ hasText: name }).filter({ hasText: '개발팀 사무실' })
	await expect(here).toContainText('10 개')

	const adjust = await more(page, here, name, '조정')
	await field(adjust, '늘리거나 줄일 수량 (예: -2)').fill('-2')
	await field(adjust, '사유').fill('e2e 실사')
	await adjust.getByRole('button', { name: '수량 조정' }).click()
	await said(page, '조정했습니다.')
	await expect(here).toContainText('8 개')

	const move = await more(page, here, name, '이동')
	await field(move, '수량').fill('3')
	await choose(field(move, '어디로'), '디자인팀 사무실')
	await move.getByRole('button', { name: '다른 곳으로 이동' }).click()
	await said(page, '옮겼습니다.')
	await expect(here).toContainText('5 개')
	await expect(page.getByRole('row').filter({ hasText: 'M650' }).filter({ hasText: '디자인팀 사무실' })).toContainText('3 개')
})

test('assets are made of a stock, where it is kept', async ({ page }) => {
	const name = unique('e2e 마우스')
	const prefix = `ST${Math.random().toString(36).slice(2, 5).toUpperCase()}`
	await signIn(page, owner.login, owner.password)
	await keep(page, name, '회의실 A')
	await page.goto('/stock')
	const here = page.getByRole('row').filter({ hasText: name })

	const convert = await more(page, here, name, '자산으로')
	await field(convert, '수량').fill('1')
	await field(convert, '태그 앞부분').fill(prefix)
	await convert.getByRole('button', { name: '자산으로 전환' }).click()
	await said(page, '자산으로 등록했습니다.')
	await expect(here).toContainText('9 개')
	await page.goto(`/assets?q=${prefix}`)
	await expect(page.getByRole('row').filter({ hasText: `${prefix}-001` })).toContainText('회의실 A')
})

test('on a phone, everything done to a stock is in its row', async ({ page }) => {
	await page.setViewportSize({ width: 360, height: 760 })
	await signIn(page, owner.login, owner.password)
	await page.goto('/stock')
	const row = page.getByRole('table', { name: '재고' }).getByRole('row').filter({ hasText: 'AA 건전지' }).first()
	await expect(row.getByRole('button', { name: '사용', exact: true })).toBeVisible()
	await row.getByRole('button', { name: /더 보기$/ }).click()
	await expect(page.getByRole('menuitem')).toHaveText(['입고', '조정', '이동', '자산으로', '내역'])
	await page.getByRole('menuitem', { name: '내역' }).click()
	await expect(page.getByRole('dialog').getByRole('table')).toContainText('입고')
	await page.keyboard.press('Escape')
	await expect(page.getByRole('dialog')).toHaveCount(0)
})

/** Opens what is behind the row's last button. */
async function more(page: Page, row: Locator, name: string, what: string): Promise<Locator> {
	await row.getByRole('button', { name: `${name} 더 보기` }).click()
	await page.getByRole('menuitem', { name: what, exact: true }).click()
	return page.getByRole('dialog')
}

/** Ten mice, kept in the space called `where`. */
async function keep(page: Page, name: string, where: string): Promise<void> {
	type Items = { items: { id: string; name: string }[] }
	const models = (await rpc(page, 'ItemModelService/List', { size: 200 })) as unknown as Items
	const spaces = (await rpc(page, 'AssetService/Search', { kind: 'space', size: 100 })) as unknown as Items
	const model = models.items.find((m) => m.name.includes('M650'))
	const space = spaces.items.find((s) => s.name === where)
	if (model === undefined || space === undefined) throw new Error(`the demo has no M650 or no ${where}`)
	await rpc(page, 'StockService/Add', { model: { id: model.id }, space: { id: space.id }, name, quantity: '10', unit: '개' })
}
