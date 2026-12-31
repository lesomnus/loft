import type { Locator, Page } from '@playwright/test'

import { card, expect, people, refusal, search, signIn, test } from './loft.js'

// The workspace's records of what was done -- its operations, and the trail of
// every write -- read a page at a time, each page from the row the one before
// ended at (EventService.Recent, AuditService.Recent): back to the first thing
// the workspace holds, and back again.

/**
 * Reads `list` on to its last page, each page once it has been answered, and
 * says how many pages there were.
 */
async function toTheEnd(page: Page, list: Locator, method: string): Promise<number> {
	const on = list.getByRole('button', { name: '다음', exact: true })
	let pages = 1
	while ((await on.count()) > 0 && (await on.isEnabled())) {
		const answered = page.waitForResponse((r) => r.url().endsWith(method))
		await on.click()
		await answered
		// Drawn once the list is busy no more.
		await expect(list).not.toHaveAttribute('aria-busy', 'true')
		await expect(list.getByText(`${pages + 1}쪽`, { exact: true })).toBeVisible()
		pages++
	}
	return pages
}

test("a workspace's operations and its trail are read back a page at a time, to the first thing it holds", async ({ page }) => {
	await signIn(page, people.reviewer.login)

	await page.goto(`/settings?tab=events`)
	const events = card(page, '최근 작업 기록')
	await expect(events.getByRole('row').nth(1)).toBeVisible()
	await expect(events.getByRole('button', { name: '이전', exact: true })).toBeDisabled()
	// The demo did more than a page of things, the first of which was to make
	// a type.
	expect(await toTheEnd(page, events, '/loft.EventService/Recent')).toBeGreaterThan(1)
	await expect(events.getByRole('row').last()).toContainText('type.add')
	await events.getByRole('button', { name: '이전', exact: true }).click()
	await expect(events.getByRole('button', { name: '다음', exact: true })).toBeEnabled()

	await page.getByRole('tab', { name: '감사 기록' }).click()
	const trail = card(page, '감사 기록')
	await expect(trail.getByRole('row').nth(1)).toBeVisible()
	expect(await toTheEnd(page, trail, '/loft.AuditService/Recent')).toBeGreaterThan(1)
	// What the trail holds first is the workspace being made, by nobody's hand.
	const first = trail.getByRole('row').last()
	await expect(first).toContainText('TenantService/Add')
	await expect(first).toContainText('시스템')
})

// Who reads them (D79): the people who run the workspace and its auditors, as
// above. A member or a manager is shown none of the records -- no tab, and a
// link to the work log kept from before opens the first tab -- and the server
// refuses them the log; what happened to one asset is still on its page.
test("a member and a manager are not shown the workspace's records, and read an asset's history on its page", async ({ page, as }) => {
	await signIn(page, people.member.login)
	await page.goto(`/settings`)
	await expect(page.getByRole('tab', { name: '유형' })).toBeVisible()
	for (const name of ['작업 기록', '감사 기록', '접속기록']) {
		await expect(page.getByRole('tab', { name, exact: true })).toHaveCount(0)
	}
	await page.goto(`/settings?tab=events`)
	await expect(card(page, '자산 유형')).toBeVisible()
	await expect(card(page, '최근 작업 기록')).toHaveCount(0)
	expect(await refusal(page, 'EventService/Recent', {})).toContain('roster에서 받은 역할로는 할 수 없는 작업입니다')

	// Their own laptop, which the demo put at their desk.
	await page.goto(`/assets`)
	await search(page, 'NB-002')
	await page.getByRole('link', { name: `${people.member.name} 노트북`, exact: true }).click()
	await expect(card(page, '이력').getByRole('listitem').filter({ hasText: '자리 배치' }).first()).toBeVisible()

	const manager = await as(people.approver.login)
	await manager.goto(`/settings`)
	await expect(manager.getByRole('tab', { name: '유형' })).toBeVisible()
	await expect(manager.getByRole('tab', { name: '작업 기록', exact: true })).toHaveCount(0)
	expect(await refusal(manager, 'EventService/List', {})).toContain('roster에서 받은 역할로는 할 수 없는 작업입니다')
})
