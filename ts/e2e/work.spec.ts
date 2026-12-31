import { choose, expect, field, find, owner, people, rpc, said, signIn, test, unique } from './loft.js'

test('a member reports a fault on an asset, and it is on the work list', async ({ page }) => {
	const symptom = unique('e2e 화면이 깜빡임')
	await signIn(page, people.reporter.login)

	await page.goto(`/work`)
	await page.getByRole('button', { name: '+ 고장 신고' }).click()
	const report = page.getByRole('dialog')
	// The demo's MN-003 is this member's monitor.
	const asset = field(report, '자산')
	await find(report, '자산', 'MN-003')
	// And picked, it stays picked (loft#53).
	await expect(asset).toContainText('MN-003')
	await field(report, '증상').fill(symptom)
	await report.getByRole('button', { name: '신고', exact: true }).click()
	await said(page, '신고했습니다. 담당자에게 전달됩니다.')

	await expect(page.getByRole('row').filter({ hasText: symptom })).toContainText('MN-003')
})

test('an order is registered on an asset, opened from the list, and finished', async ({ page }) => {
	const name = unique('e2e 토너 교체')
	await signIn(page, owner.login, owner.password)
	const asset = await rpc(page, 'AssetService/Add', { name: unique('e2e 프린터'), kind: 'item', tag: unique('EW').replace(/\W+/g, '-').toUpperCase() })
	await rpc(page, 'WorkOrderService/Add', { asset: { id: asset.id }, kind: 'repair', name })

	await page.goto(`/work`)
	const row = page.getByRole('row').filter({ hasText: name })
	await row.getByRole('button', { name }).click()
	await page.getByRole('dialog').getByRole('button', { name: '완료', exact: true }).click()
	const finish = page.getByRole('dialog')
	await finish.locator('button[type=submit]').click()
	await expect(page.getByRole('dialog')).toHaveCount(0)
	await expect(row).toHaveCount(0)

	// Done, it is among all of them.
	await page.goto(`/work?status=all`)
	await expect(row).toContainText('완료')
})

test('an order is changed, and another is called off', async ({ page }) => {
	const name = unique('e2e 거치대 수리')
	const off = unique('e2e 점검')
	await signIn(page, owner.login, owner.password)
	const asset = await rpc(page, 'AssetService/Add', { name: unique('e2e 거치대'), kind: 'item', tag: unique('EW').replace(/\W+/g, '-').toUpperCase() })
	for (const v of [name, off]) await rpc(page, 'WorkOrderService/Add', { asset: { id: asset.id }, kind: 'repair', name: v })

	await page.goto(`/work`)
	const row = page.getByRole('row').filter({ hasText: name })
	await row.getByRole('button', { name }).click()
	await page.getByRole('dialog').getByRole('button', { name: '수정', exact: true }).click()
	const edit = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: '작업 수정' }) })
	await field(edit, '작업').fill(`${name} 2차`)
	await choose(field(edit, '상태'), '진행 중')
	await edit.getByRole('button', { name: '저장', exact: true }).click()
	await expect(page.getByRole('dialog')).toHaveCount(0)
	await expect(row).toContainText(`${name} 2차`)
	await expect(row).toContainText('진행 중')

	const called = page.getByRole('row').filter({ hasText: off })
	await called.getByRole('button', { name: off }).click()
	await page.getByRole('dialog').getByRole('button', { name: '취소', exact: true }).click()
	const sure = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: '작업 취소' }) })
	await sure.getByRole('button', { name: '작업 취소', exact: true }).click()
	await expect(page.getByRole('dialog')).toHaveCount(0)
	await expect(called).toHaveCount(0)
	await page.goto(`/work?status=all`)
	await expect(called).toContainText('취소')
})
