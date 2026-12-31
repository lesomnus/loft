/**
 * Who is signed in, what they have, and what is theirs to say: that something
 * handed over arrived, and whether they are told things by mail.
 *
 * @module
 */

import {
	Badge,
	Button,
	ButtonAnchor,
	CheckboxField,
	DangerZone,
	DangerZoneRow,
	DescriptionList,
	DetailPage,
	Grid,
	List,
	ListItem,
	PageHeader,
	Section,
	SectionHeading,
	SkeletonGroup,
	Stack,
	Text,
} from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded, Mark } from '../../app/view.js'

export type MeViewProps = {
	name: string
	login: string
	email: string
	team: string
	workspace: string
	/** roster's page of how they sign in, and the one to delete their account at. Not there where the deployment names none. */
	manage?: string
	leave?: string
	/** Whether they are told by mail as well. */
	mail: boolean
	mailBusy?: boolean
	onMail: (on: boolean) => void
	/** What was handed to them and they have not said arrived. */
	waiting: Loaded<{ id: string; what: string; memo: string }[]>
	onAcknowledge: (id: string) => Promise<void>
	assets: Loaded<{ id: string; tag: string; name: string; state: Mark }[]>
	loans: Loaded<{ id: string; name: string; due: string }[]>
}

export default function MeView(props: MeViewProps): ReactNode {
	const { waiting, assets, loans } = props
	return (
		<DetailPage scrollbarLabel="내 정보 스크롤">
			<SkeletonGroup>
				<Stack gap="md" paddingTop="md">
					<PageHeader
						title="내 정보"
						description={props.manage === undefined ? '로그인 방법은 roster에서 관리합니다' : undefined}
						actions={props.manage !== undefined && <ButtonAnchor href={props.manage}>로그인 방법 관리</ButtonAnchor>}
					/>

					{/* What is asked of the person first, and who they are beside it. */}
					<Grid columns={['1fr', 340]} gap="md" align="start" below={{ width: 720, columns: 1 }}>
						<Stack gap="md">
							<Section>
								<SectionHeading title="인수 확인이 필요한 것" />
								<List dividers query={waiting} empty="없습니다.">
									{waiting.data?.map((x) => (
										<ListItem
											key={x.id}
											href={`/custody/${x.id}`}
											truncate={false}
											title={x.what}
											description={x.memo}
											actions={
												<Button variant="solid" onClick={() => props.onAcknowledge(x.id)}>
													받았습니다
												</Button>
											}
										/>
									))}
								</List>
							</Section>

							<Section>
								<SectionHeading title="대여 중" />
								<List dividers query={loans} empty="없습니다.">
									{loans.data?.map((x) => (
										<ListItem key={x.id} href={`/custody/${x.id}`} truncate={false} title={x.name} description={`반납 ${x.due}`} />
									))}
								</List>
							</Section>

							<Section>
								<SectionHeading title="가지고 있는 자산" />
								<List dividers query={assets} empty="없습니다.">
									{assets.data?.map((a) => (
										<ListItem
											key={a.id}
											href={`/assets/${a.id}`}
											truncate={false}
											title={a.name}
											description={a.tag}
											trailing={<Badge tone={a.state.tone}>{a.state.word}</Badge>}
										/>
									))}
								</List>
							</Section>
						</Stack>
						<Stack gap="md">
							<Section>
								<SectionHeading title="계정" />
								<DescriptionList
									columns={2}
								collapseAt={400}
									rows={[
										{ label: '이름', value: <Text size="md">{props.name}</Text> },
										{ label: '아이디', value: <Text size="md">{props.login}</Text> },
										{ label: '이메일', value: <Text size="md">{props.email}</Text> },
										{ label: '소속', value: <Text size="md">{props.team}</Text> },
										{ label: '조직', value: <Text size="md">{props.workspace}</Text> },
									]}
								/>
							</Section>

							<Section>
								<SectionHeading title="알림" />
								<CheckboxField
									label="알림을 메일로도 받기"
									description="승인 요청과 그 결과, 반납 연체, 다가오는 정기 점검을 메일로도 보냅니다. 끄면 앱에서만 받습니다."
									checked={props.mail}
									// Not disabled while it is asked: that would take the focus from it.
									aria-busy={props.mailBusy}
									onChange={(e) => {
										if (!props.mailBusy) props.onMail(e.target.checked)
									}}
								/>
							</Section>
						</Stack>
					</Grid>

					{props.leave !== undefined && (
						<DangerZone title="계정 탈퇴">
							<DangerZoneRow
								label="이 계정을 지웁니다"
								description="계정을 지우면 이 워크스페이스에서 나가게 됩니다. 지운 뒤 유예 기간 동안은 roster에서 되살릴 수 있고, 그 뒤에는 기록에 남은 이름이 지워집니다. 내가 마지막 소유자이면 워크스페이스는 다른 구성원에게 넘어가고, 아무도 없으면 닫힙니다."
								action={
									<ButtonAnchor href={props.leave} variant="outline" danger>
										roster에서 계정 지우기
									</ButtonAnchor>
								}
							/>
						</DangerZone>
					)}
				</Stack>
			</SkeletonGroup>
		</DetailPage>
	)
}
