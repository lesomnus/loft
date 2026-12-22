import { expect, people, submitSignIn, test } from './loft.js'

test('a password signs in to the workspace, a wrong one does not, and signing out ends it', async ({ page }) => {
	const p = people.signIn
	await page.goto('/')

	await submitSignIn(page, p.login, 'not-the-password')
	await expect(page.getByText('아이디 또는 비밀번호가 맞지 않습니다.')).toBeVisible()

	await submitSignIn(page, p.login)
	// Into the workspace the deployment serves, which is all of it (D85).
	await expect(page).toHaveURL(/\/$/)
	await expect(page.getByRole('link', { name: new RegExp(`^${p.name}`) })).toBeVisible()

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
