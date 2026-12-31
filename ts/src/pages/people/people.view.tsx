/**
 * The person records a workspace keeps, by the team each is in, and the
 * companies it deals with.
 *
 * @module
 */

import {
	ActionMenu,
	Alert,
	Badge,
	Button,
	ButtonAnchor,
	DetailPage,
	EmptyState,
	FormField,
	Grid,
	List,
	ListItem,
	PageHeader,
	Section,
	SectionHeading,
	Stack,
	Tabs,
	Text,
} from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { useNarrow } from '../../app/hooks.js'
import type { Mark } from '../../app/view.js'

export type PartyRow = {
	id: string
	name: string
	/** How they are reached and what they are numbered. */
	about: string
	/** That a member signs in as them, or is leaving. */
	login?: Mark
	/** That nobody does; neither is there for a company. */
	note?: string
}

export type PeopleViewProps = {
	/** How many people and teams there are. */
	count: string
	/** For whoever keeps the records: that members are roster's, and where that is. */
	roster?: { href: string }
	tabs: { id: string; label: string }[]
	tab: string
	onTab: (id: string) => void
	search: string
	onSearch: (v: string) => void
	/** The members no record is; none for somebody who may not link them. */
	recordless: { id: string; name: string; login: string }[]
	/** Whoever is in each, of those that match what is typed. */
	teams: { id: string; name: string; kind: string; people: PartyRow[] }[]
	/** Whoever is in none. */
	loose: PartyRow[]
	/** Those that match, and whether there is any. */
	vendors: PartyRow[]
	anyVendor: boolean
	onOpen: (id: string) => void
	/** Not there for somebody who may not. */
	onAdd?: (kind: 'person' | 'team' | 'vendor') => void
}

export default function PeopleView(props: PeopleViewProps): ReactNode {
	const narrow = useNarrow()
	const { onAdd, teams, loose, vendors, recordless } = props
	const row = (p: PartyRow) => (
		<ListItem
			key={p.id}
			onClick={() => props.onOpen(p.id)}
			title={p.name}
			description={p.about}
			truncate={false}
			metadata={p.note}
			trailing={p.login !== undefined && <Badge tone={p.login.tone}>{p.login.word}</Badge>}
		/>
	)
	const nobody = (
		<Section>
			<EmptyState size="compact" titleAs="p" title="찾는 이름이 없습니다." role="status" />
		</Section>
	)
	return (
		<DetailPage scrollbarLabel="사람 스크롤">
			<Stack gap="md" paddingTop="md">
				<PageHeader
					title="사람"
					description={props.count}
					actions={
						onAdd !== undefined && (
							<>
								{!narrow && <Button onClick={() => onAdd('team')}>+ 팀</Button>}
								{!narrow && <Button onClick={() => onAdd('vendor')}>+ 거래처</Button>}
								<Button variant="solid" onClick={() => onAdd('person')}>
									+ 사람
								</Button>
								{narrow && (
									<ActionMenu
										label="사람 더 보기"
										items={[
											{ label: '팀 추가', run: () => onAdd('team') },
											{ label: '거래처 추가', run: () => onAdd('vendor') },
										]}
									/>
								)}
							</>
						)
					}
				/>
				{props.roster !== undefined && (
					<Alert role="note" aria-label="구성원 관리" actions={props.roster.href !== '' && <ButtonAnchor href={props.roster.href}>roster 열기</ButtonAnchor>}>
						구성원과 로그인, 역할은 roster에서 관리합니다. 넣고 빼는 일과 비밀번호, 누가 무엇을 할 수 있는지는 거기서 하고, 여기서는 사람 기록을 다룹니다.
					</Alert>
				)}
				<Grid columns={['1fr', 320]} gap="md" align="end" below={{ width: 640, columns: 1 }}>
					<Tabs items={props.tabs} value={props.tab} onValueChange={props.onTab} prefix="people" panelId="people-panel" aria-label="누구" />
					<FormField label="검색">
						<input type="search" placeholder="이름, 이메일, 사번" value={props.search} onChange={(e) => props.onSearch(e.target.value)} />
					</FormField>
				</Grid>
				<Stack role="tabpanel" id="people-panel" aria-labelledby={`people-${props.tabs.findIndex((t) => t.id === props.tab)}`} gap="md">
					{props.tab === 'org' && recordless.length > 0 && (
						<Section>
							<SectionHeading title={`사람 기록이 없는 구성원 (${recordless.length})`} />
							<List dividers>
								{recordless.map((h) => (
									<ListItem key={h.id} title={h.name} description={h.login} />
								))}
							</List>
							<Text variant="caption">사람 기록을 열어 구성원과 잇기로 잇습니다.</Text>
						</Section>
					)}
					{props.tab === 'org' && teams.length === 0 && loose.length === 0 && nobody}
					{props.tab === 'org' && (
						<Grid columns={2} gap="md" align="start" below={{ width: 720, columns: 1 }}>
							{/* One with nobody in it, last: beside a long one it would be a hole. */}
						{[...teams.filter((t) => t.people.length > 0), ...teams.filter((t) => t.people.length === 0)].map((t) => (
								<Section key={t.id}>
									<SectionHeading title={`${t.name} (${t.people.length})`} actions={<Text variant="caption">{t.kind}</Text>} />
									<List dividers empty="아무도 없습니다.">{t.people.map(row)}</List>
								</Section>
							))}
							{loose.length > 0 && (
								<Section>
									<SectionHeading title={`소속 없음 (${loose.length})`} />
									<List dividers>{loose.map(row)}</List>
								</Section>
							)}
						</Grid>
					)}
					{props.tab === 'vendor' && vendors.length === 0 && props.anyVendor && nobody}
					{props.tab === 'vendor' && (vendors.length > 0 || !props.anyVendor) && (
						<Section aria-label="거래처">
							<List dividers aria-label="거래처" empty="거래처가 없습니다.">
								{vendors.map(row)}
							</List>
						</Section>
					)}
				</Stack>
			</Stack>
		</DetailPage>
	)
}
