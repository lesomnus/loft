import { card, choose, expect, field, idOf, owner, people, rpc, said, signIn, test, unique } from './loft.js'

test('an inventory count of a room finds what is scanned in it', async ({ page }) => {
	const name = unique('e2e 서버실 실사')
	await signIn(page, people.counts.login)

	await page.goto(`/counts`)
	await page.getByRole('button', { name: '+ 실사 시작' }).click()
	const start = page.getByRole('dialog')
	await choose(field(start, '범위 (공간)'), '서버실')
	await field(start, '이름').fill(name)
	await start.getByRole('button', { name: '시작', exact: true }).click()
	await said(page, '시작했습니다.')
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name)

	// A scanner types what it read and presses Enter.
	const scan = page.getByPlaceholder('QR을 스캔하거나 태그를 입력 후 Enter')
	await scan.fill('RK-001')
	await scan.press('Enter')
	await said(page, '확인: RK-001')
	await expect(scan).toHaveValue('')

	const found = card(page, '결과').getByRole('listitem').filter({ hasText: 'RK-001' })
	await expect(found).toContainText('서버 랙 A')
	await expect(found.getByText('확인', { exact: true })).toBeVisible()
})

test.describe('on a phone', () => {
	test.use({ viewport: { width: 360, height: 760 } })

	test('a count is walked: the scan stays at hand, a scan made offline goes later, and what is missing is dealt with', async ({ page, context }) => {
		await signIn(page, owner.login, owner.password)
		const n = Math.random().toString(36).slice(2, 7).toUpperCase()
		const room = await rpc(page, 'AssetService/Add', { name: unique('e2e 실사 방'), kind: 'space' })
		for (const tag of [`EC-${n}`, `ED-${n}`]) await rpc(page, 'AssetService/Add', { name: 'e2e 실사할 것', kind: 'item', tag, to: { id: room.id } })
		const count = await rpc(page, 'InventoryCountService/Add', { scope: { id: room.id }, name: unique('e2e 걷는 실사') })

		await page.goto(`/counts/${idOf(count.id)}`)
		const scan = page.getByPlaceholder('QR을 스캔하거나 태그를 입력 후 Enter')
		await expect(scan).toBeInViewport({ ratio: 1 })
		await expect(page.getByRole('button', { name: '카메라', exact: true })).toBeInViewport({ ratio: 1 })

		await context.setOffline(true)
		await scan.fill(`EC-${n}`)
		await scan.press('Enter')
		await said(page, '오프라인: 저장해 두었다가 연결되면 보냅니다.')
		await expect(page.getByText('보내지 못한 스캔 1건')).toBeInViewport()
		await context.setOffline(false)
		await expect(page.getByText('보내지 못한 스캔')).toHaveCount(0)
		const found = card(page, '결과').getByRole('listitem')
		await expect(found.filter({ hasText: `EC-${n}` })).toBeVisible()

		await page.getByRole('button', { name: '대조', exact: true }).click()
		await said(page, '대조했습니다. 못 찾은 자산이 표시됩니다.')
		await page.getByRole('group', { name: '결과 거르기' }).getByRole('button', { name: /미발견/ }).click()
		await expect(found).toHaveCount(1)
		await expect(found).toContainText(`ED-${n}`)
		await found.getByRole('button', { name: '처리', exact: true }).click()
		const resolve = page.getByRole('dialog')
		await choose(field(resolve, '처리'), '무시')
		await resolve.getByRole('button', { name: '처리', exact: true }).click()
		await said(page, '처리했습니다.')
		await expect(found.getByRole('button', { name: '처리', exact: true })).toHaveCount(0)
		await page.getByRole('button', { name: '전체 보기' }).click()
		await expect(found).toHaveCount(2)
		// Nothing on the way scrolls sideways.
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)

		await page.getByRole('button', { name: '실사 종료' }).click()
		await page.getByRole('dialog').getByRole('button', { name: '실사 종료' }).click()
		await said(page, '종료했습니다.')
		await expect(scan).toHaveCount(0)
	})
})
