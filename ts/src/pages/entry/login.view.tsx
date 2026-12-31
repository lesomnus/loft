/**
 * Signing in: a button for each way through the issuer, and a password where
 * the server takes one.
 *
 * @module
 */

import { Alert, Button, FormField, Image, Stack, Text } from '@lesomnus/nox'
import { useState, type FormEvent, type ReactNode } from 'react'

import { Mark } from './marks.js'

export type LoginViewProps = {
	/** Whether people sign in through an issuer, and by which of its connections: none is one button for all. */
	sso: boolean
	providers: { connection: string; label: string; mark?: string }[]
	/** Whether a password is taken here. */
	password: boolean
	/** Why the last try did not do. */
	bad?: string
	onThrough: (connection?: string) => void
	/** Settles once it is known what the password came to. */
	onPassword: (login: string, password: string) => Promise<void>
}

export default function LoginView(props: LoginViewProps): ReactNode {
	const [busy, setBusy] = useState(false)
	const submit = (e: FormEvent<HTMLFormElement>): void => {
		e.preventDefault()
		if (busy) return
		const f = new FormData(e.currentTarget)
		setBusy(true)
		void props.onPassword(String(f.get('login') ?? ''), String(f.get('password') ?? '')).finally(() => setBusy(false))
	}

	return (
		<Stack as="main" align="center" justify="center" minHeight="100dvh" padding="lg" background="canvas" color="text">
			<Stack width="fill" maxWidth={380} gap="xl" padding="xl" radius="xl" background="surface">
				<Stack direction="row" align="center" gap="md">
					<Image src="/icon.svg" alt="" width={44} height={44} />
					<Stack width="fill">
						<Text as="h1" variant="heading">
							Loft
						</Text>
						<Text as="p" variant="muted">
							자산 · 공간 관리
						</Text>
					</Stack>
				</Stack>

				{props.sso && (
					<Stack gap="sm">
						{props.providers.length === 0 ? (
							<Button variant="solid" onClick={() => props.onThrough()}>
								로그인
							</Button>
						) : (
							props.providers.map((p) => (
								<Button key={p.connection} variant="outline" onClick={() => props.onThrough(p.connection)}>
									<Stack direction="row" align="center" justify="center" gap="sm">
										<Mark of={p.mark} />
										<Text>{p.label} 계정으로 로그인</Text>
									</Stack>
								</Button>
							))
						)}
					</Stack>
				)}

				{props.sso && props.password && (
					<Text as="p" variant="caption" align="center">
						또는 아이디로
					</Text>
				)}

				{props.password && (
					<form onSubmit={submit}>
						<Stack gap="xl">
							<Stack gap="md">
								<FormField label="아이디 또는 이메일">
									<input name="login" autoComplete="username" autoCapitalize="none" autoFocus required />
								</FormField>
								<FormField label="비밀번호">
									<input name="password" type="password" autoComplete="current-password" required />
								</FormField>
							</Stack>
							<Button type="submit" variant="solid" loading={busy}>
								로그인
							</Button>
						</Stack>
					</form>
				)}

				{props.bad !== undefined && <Alert tone="danger">{props.bad}</Alert>}
			</Stack>
		</Stack>
	)
}
