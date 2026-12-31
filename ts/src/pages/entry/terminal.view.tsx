/**
 * A terminal asking to be signed in as whoever opened its address: what is
 * asked, for them to hold against the terminal, and their answer.
 *
 * @module
 */

import { Alert, Button, ButtonAnchor, DescriptionList, Divider, Skeleton, Stack, Text } from '@lesomnus/nox'
import type { ReactNode } from 'react'

/** What the terminal asks. `allow` is what it asked to be narrowed to; empty is all the person may do. */
export type Asked = { code: string; client: string; origin: string; when: string; allow: string[] }

export type TerminalState = { at: 'loading' } | { at: 'asking'; asked: Asked } | { at: 'gone' } | { at: 'approved' } | { at: 'denied' } | { at: 'failed'; why: string }

export type TerminalViewProps = {
	/** Who the terminal would be signed in as. */
	login: string
	state: TerminalState
	/** The answer on its way. */
	answering?: 'approve' | 'deny'
	onAnswer: (to: 'approve' | 'deny') => void
	onSignOut: () => void
}

export default function TerminalView(props: TerminalViewProps): ReactNode {
	const { state, answering } = props
	return (
		<Stack as="main" align="center" justify="center" minHeight="100dvh" padding="lg" background="canvas" color="text">
			<Stack width="fill" maxWidth={520} gap="lg" padding="xl" radius="xl" background="surface" aria-busy={state.at === 'loading'}>
				<Text as="h1" variant="heading">
					터미널 로그인
				</Text>

				{state.at === 'loading' && <Skeleton variant="rect" height={240} />}
				{state.at === 'gone' && (
					<Alert tone="warning">
						이 요청은 없거나 시간이 지났습니다. 터미널에서 <Text variant="mono">loft auth login</Text>을 다시 실행하세요.
					</Alert>
				)}
				{state.at === 'failed' && <Alert tone="danger">{state.why}</Alert>}
				{state.at === 'approved' && <Alert tone="success">승인했습니다. 터미널로 돌아가세요.</Alert>}
				{state.at === 'denied' && <Alert tone="info">거절했습니다. 터미널은 로그인되지 않습니다.</Alert>}

				{state.at === 'asking' && (
					<>
						<Text as="p">
							<Text as="strong" weight="semibold">
								{props.login}
							</Text>
							(으)로 터미널이 로그인하려고 합니다.
						</Text>
						<DescriptionList
							columns={1}
							rows={[
								{
									label: '코드',
									value: (
										<Text variant="mono" size="xl" weight="semibold">
											{state.asked.code}
										</Text>
									),
								},
								{ label: '터미널', value: state.asked.client },
								{ label: '요청한 곳', value: state.asked.origin },
								{ label: '요청 시각', value: state.asked.when },
								{
									label: '할 수 있는 것',
									value:
										state.asked.allow.length === 0 ? (
											'이 계정이 할 수 있는 모든 작업'
										) : (
											<Stack gap="sm">
												<Stack as="ul" gap="xs">
													{state.asked.allow.map((v) => (
														<Stack key={v} as="li">
															<Text variant="mono">{v}</Text>
														</Stack>
													))}
												</Stack>
												<Text variant="caption">이 터미널은 이 작업만 할 수 있습니다.</Text>
											</Stack>
										),
								},
							]}
						/>
						<Alert tone="warning" role="note">
							방금 내 컴퓨터의 터미널에서 <Text variant="mono">loft auth login</Text>을 실행했고, 터미널에 같은 코드가 보일 때만 승인하세요. 누군가 이 주소를 보내며 승인해 달라고 했다면
							거절하세요.
						</Alert>
						<Stack direction="row" justify="end" gap="sm">
							<Button variant="outline" disabled={answering === 'approve'} loading={answering === 'deny'} onClick={() => props.onAnswer('deny')}>
								거절
							</Button>
							<Button variant="solid" disabled={answering === 'deny'} loading={answering === 'approve'} onClick={() => props.onAnswer('approve')}>
								승인
							</Button>
						</Stack>
					</>
				)}

				<Divider decorative />
				<Stack direction="row" wrap align="center" justify="space-between" gap="sm">
					<ButtonAnchor href="/">
						Loft로 돌아가기
					</ButtonAnchor>
					<Button variant="outline" onClick={props.onSignOut}>로그아웃</Button>
				</Stack>
			</Stack>
		</Stack>
	)
}
