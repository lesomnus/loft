import { Alert, Button, DescriptionList, FormField, SettingSection, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

export type NameViewProps = {
	/** The name the workspace says itself; empty for none. */
	name: string
	/** What it is called now, by its name or by what it is called after. */
	called: string
	address: string
	/** The workspace's people whose names are in what is typed. */
	peopleIn: (name: string) => string[]
	onSave: (name: string) => Promise<void>
}

export default function NameView(props: NameViewProps): ReactNode {
	const [name, setName] = useState(props.name)
	const [busy, setBusy] = useState(false)
	const said = name.trim()
	const people = props.peopleIn(said)
	return (
		<SettingSection title="워크스페이스">
			<form
				onSubmit={(e) => {
					e.preventDefault()
					setBusy(true)
					void props.onSave(said).finally(() => setBusy(false))
				}}
			>
				<Stack gap="md">
					<FormField
						label="이름"
						hint="구성원의 화면과 알림 메일이 이 이름으로 부릅니다. 비워 두면 주소로 부릅니다. 이름은 누구의 정보도 아니어서 작업 기록에 그대로 남으니, 사람의 이름은 넣지 마세요."
					>
						<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="예: 연구지원팀 장비" />
					</FormField>
					{people.length > 0 && (
						<Alert tone="warning" role="status">
							이름에 이 워크스페이스에 있는 사람의 이름({people.join(', ')})이 들어 있습니다. 워크스페이스 이름은 작업 기록에 그대로 남아, 그 사람의 정보를 지워도 지워지지 않습니다. 주소로 부르려면 비워 두세요.
						</Alert>
					)}
					<DescriptionList
						columns={1}
						rows={[
							{ label: '지금 부르는 이름', value: props.called },
							{ label: '주소', value: `@${props.address} — 바꿔야 한다면 운영자에게 요청하세요` },
						]}
					/>
					<Stack direction="row" justify="end">
						<Button type="submit" variant="solid" disabled={said === props.name} loading={busy}>
							저장
						</Button>
					</Stack>
				</Stack>
			</form>
		</SettingSection>
	)
}
