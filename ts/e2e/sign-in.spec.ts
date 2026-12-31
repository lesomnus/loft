import { expect, people, submitSignIn, test } from './loft.js'

test('a password signs in to the workspace, a wrong one does not, and signing out ends it', async ({ page }) => {
	const p = people.signIn
	await page.goto('/')

	await submitSignIn(page, p.login, 'not-the-password')
	await expect(page.getByText('아이디 또는 비밀번호가 맞지 않습니다.')).toBeVisible()

	await submitSignIn(page, p.login)
	// Into the workspace the deployment serves, which is all of it (D85).
	await expect(page).toHaveURL(/\/$/)
	// In the menu: the dashboard lists things of that person's, named after them.
	await expect(page.getByRole('complementary').getByRole('link', { name: new RegExp(`^${p.name}`) })).toBeVisible()

	await page.getByRole('button', { name: '로그아웃', exact: true }).click()
	await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible()
	// And it stays ended: the cookie names a session that is gone.
	await page.reload()
	await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible()
})

test('somebody roster asks a second factor of is told a password is no way in, and not that it is wrong', async ({ page }) => {
	// As `POST /session` answers it (`session.SecondFactor`): the roster this
	// server carries keeps no second factor for anybody.
	await page.route('**/session', (route) =>
		route.request().method() === 'POST' ? route.fulfill({ status: 403, contentType: 'text/plain', body: 'more than a password at roster\n' }) : route.fallback(),
	)
	await page.goto('/')
	await submitSignIn(page, people.signIn.login)
	await expect(page.getByText('2단계 인증이 필요한 계정인데, 이곳에서는 비밀번호로만 로그인할 수 있습니다. 관리자에게 문의하세요.')).toBeVisible()
	await expect(page.getByRole('button', { name: '로그아웃', exact: true })).toHaveCount(0)
})

test('a closed workspace says when it was closed and what goes when, and lets a person sign out', async ({ page }) => {
	// As `GET /session` tells it (D83): the workspace the tests share stays open.
	await page.route('**/session', async (route) => {
		if (route.request().method() !== 'GET') return route.fallback()
		const res = await route.fetch()
		if (!res.ok()) return route.fulfill({ response: res })
		const who = (await res.json()) as { workspace: object }
		await route.fulfill({ response: res, json: { ...who, workspace: { ...who.workspace, name: 'e2e 닫힌 곳', closed: '2026-01-04T03:00:00Z', destroy: '2026-02-03T03:00:00Z' } } })
	})
	await page.goto('/')
	await submitSignIn(page, people.signIn.login)
	await expect(page.getByRole('heading', { name: 'e2e 닫힌 곳 — 닫힌 워크스페이스' })).toBeVisible()
	await expect(page.getByText('2026. 1. 4.에 닫혔습니다. 다시 열거나 데이터를 받으려면 운영자에게 문의하세요.')).toBeVisible()
	await expect(page.getByText('복구하지 않으면 2026. 2. 3. 이후 이 워크스페이스의 모든 데이터가 지워집니다.')).toBeVisible()
	await expect(page.getByRole('navigation', { name: '메뉴' })).toHaveCount(0)

	await page.getByRole('button', { name: '로그아웃', exact: true }).click()
	await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible()
})
