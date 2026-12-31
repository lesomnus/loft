import { expect, owner, pick, rpc, signIn, test, unique } from './loft.js'

// 공간: the spaces as they are, as they were, and what changed between.

test('a space is picked in the tree, and what is in it is listed; the arrows go through the tree', async ({ page }) => {
	await signIn(page, owner.login, owner.password)
	await page.getByRole('navigation', { name: '메뉴' }).getByRole('link', { name: '공간', exact: true }).click()
	await expect(page.getByText('왼쪽에서 공간을 고르세요.')).toBeVisible()

	const tree = page.getByRole('tree', { name: '공간 구조' })
	await tree.getByRole('treeitem', { name: '본사 › 4층', exact: true }).click()
	const inside = page.getByRole('list', { name: '바로 안에 있는 것' })
	await expect(page.getByRole('heading', { name: '본사 › 4층', exact: true })).toBeVisible()
	await expect(inside.getByRole('listitem').filter({ hasText: '창고' })).toContainText('공간')
	await expect(page.getByRole('link', { name: /^하위 전체 \d+개$/ })).toBeVisible()

	// The one after it in the tree, by the keyboard alone.
	await page.keyboard.press('ArrowDown')
	await page.keyboard.press('Enter')
	await expect(page.getByRole('heading', { name: '본사 › 4층 › 경영지원팀 사무실', exact: true })).toBeVisible()

	// The address has it, so it is there again.
	await page.reload()
	await expect(tree.getByRole('treeitem', { name: '본사 › 4층 › 경영지원팀 사무실' })).toHaveAttribute('aria-selected', 'true')
	await page.getByRole('link', { name: '공간 상세' }).click()
	await expect(page.getByRole('heading', { level: 1 })).toContainText('경영지원팀 사무실')
})

test('a space is seen as it was at a moment, and what changed in it between two', async ({ page }) => {
	const name = unique('e2e 화분')
	await signIn(page, owner.login, owner.password)
	const spaces = (await rpc(page, 'AssetService/Search', { kind: 'space', size: 100 })) as unknown as { items: { id: string; name: string }[] }
	const top = spaces.items.find((s) => s.name === '본사')
	if (top === undefined) throw new Error('the demo has no 본사')
	const day = 86400_000
	await rpc(page, 'AssetService/Add', { name, kind: 'item', to: { id: top.id }, dateOccurred: new Date(Date.now() - 10 * day).toISOString() })

	await page.goto('/spaces')
	await page.getByRole('tab', { name: '시점 이동' }).click()
	// Of the spaces the first is what it opens on, whichever that is.
	await pick(page, '기준 공간', '본사')
	const then = page.getByRole('tree', { name: '그때의 모습' })
	const at = page.getByLabel('시점', { exact: true })
	await at.fill(local(Date.now() - 5 * day))
	await expect(then.getByRole('treeitem', { name })).toBeVisible()
	// It was there five days ago, and nobody had recorded it yet.
	await page.getByLabel('기록 기준').fill(local(Date.now() - 5 * day))
	await expect(then.getByRole('treeitem', { name })).toHaveCount(0)
	await page.getByLabel('기록 기준').fill('')
	await expect(then.getByRole('treeitem', { name })).toBeVisible()
	// Before there was anything at all, and with no moment to read.
	await at.fill('2001-01-01T00:00')
	await expect(page.getByText('그때는 아무것도 없었습니다.')).toBeVisible()
	await at.fill('')
	await expect(page.getByRole('alert')).toContainText('시점을 적어 주세요.')

	await page.getByRole('tab', { name: '변화 비교' }).click()
	await page.getByLabel('이전 시점').fill(local(Date.now() - 11 * day))
	await page.getByLabel('이후 시점').fill(local(Date.now() - 9 * day))
	await expect(page.getByRole('row').filter({ hasText: name }).first()).toContainText('들어옴')
	await page.getByLabel('이후 시점').fill(local(Date.now() - 10.5 * day))
	await expect(page.getByRole('row').filter({ hasText: name })).toHaveCount(0)
})

/** A moment as a field in Korea writes it. */
function local(at: number): string {
	return new Date(at + 9 * 3600_000).toISOString().slice(0, 16)
}
