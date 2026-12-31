/**
 * Signing in, by the ways the server says there are.
 *
 * @module
 */

import { useState, type ReactNode } from 'react'

import { sessions, type SignedIn, type Ways } from '../../session.js'
import LoginView from './login.view.js'

/** What a sign-in through the issuer came back as (`/?signin=`), in words. */
const cameBack: Record<string, string> = {
	refused: '로그인을 취소했습니다.',
	failed: '로그인하지 못했습니다. 다시 해 보세요.',
	unavailable: '지금은 로그인을 확인할 수 없습니다. 잠시 뒤에 다시 해 보세요.',
	// Somebody roster binds no role of Loft's (D89): what they may do is the
	// roles the tenant's administrators bind them at roster.
	norole: 'Loft에서 받은 역할이 없습니다. roster에서 이 워크스페이스의 관리자에게 역할을 받으세요.',
}

/** Why a password did not do, in words. `sso` is whether there is a button above the form to go by instead. */
function refusal(v: Exclude<SignedIn, 'in'>, sso: boolean): string {
	switch (v) {
		case 'wrong':
			return '아이디 또는 비밀번호가 맞지 않습니다.'
		case 'norole':
			return cameBack.norole ?? ''
		case 'second-factor':
			return sso
				? '2단계 인증이 필요한 계정이라 비밀번호만으로는 로그인할 수 없습니다. 위의 버튼으로 로그인하세요.'
				: '2단계 인증이 필요한 계정인데, 이곳에서는 비밀번호로만 로그인할 수 있습니다. 관리자에게 문의하세요.'
		case 'unavailable':
			return '지금은 로그인을 확인할 수 없습니다. 잠시 뒤에 다시 해 보세요.'
		default:
			return `로그인할 수 없습니다 (${v.status}).`
	}
}

/** What the last round trip came to, read once and taken out of the address. */
function signinOutcome(): string {
	const q = new URLSearchParams(location.search)
	const v = q.get('signin')
	if (v === null) return ''
	q.delete('signin')
	const rest = q.toString()
	history.replaceState(null, '', location.pathname + (rest === '' ? '' : '?' + rest) + location.hash)
	return cameBack[v] ?? cameBack['failed'] ?? ''
}

export function Login(props: { ways: Ways; onIn: () => void }): ReactNode {
	const [bad, setBad] = useState(signinOutcome)
	const { sso, providers, password } = props.ways
	return (
		<LoginView
			sso={sso}
			providers={providers}
			password={password}
			bad={bad === '' ? undefined : bad}
			onThrough={(connection) => sessions.signInThrough(connection)}
			onPassword={async (login, secret) => {
				setBad('')
				try {
					const v = await sessions.signIn(login, secret)
					if (v === 'in') props.onIn()
					else setBad(refusal(v, sso))
				} catch {
					setBad('서버에 연결할 수 없습니다.')
				}
			}}
		/>
	)
}
