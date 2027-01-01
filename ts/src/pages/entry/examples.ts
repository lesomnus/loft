import { example, nothing, type Examples } from '../../app/example.js'
import CheckingView from './checking.view.js'
import ClosedView from './closed.view.js'
import LoginView from './login.view.js'
import UnknownView from './unknown.view.js'

export const examples: Examples = {
	'./checking.view.tsx': example(CheckingView, {}),
	'./closed.view.tsx': example(ClosedView, { workspace: '예시 회사', closed: '2026. 1. 4.', destroyed: '2026. 2. 3.', onSignOut: nothing }),
	'./login.view.tsx': example(LoginView, {
		sso: true,
		providers: [
			{ connection: 'google', label: 'Google', mark: 'google' },
			{ connection: 'microsoft', label: 'Microsoft', mark: 'microsoft' },
			{ connection: 'github', label: 'GitHub', mark: 'github' },
		],
		password: true,
		bad: '아이디 또는 비밀번호가 맞지 않습니다.',
		onThrough: nothing,
		onPassword: async () => {},
	}),
	'./unknown.view.tsx': example(UnknownView, { why: '로그인을 읽을 수 없습니다 (500)', onRetry: nothing }),
}
