import { useMemo, useRef, useState, type ReactNode } from 'react'

import type { Party } from '../../../gen/loft/org_pb.js'
import { AssetService, HolderService, PartyService, idBytes, idStr, ref } from '../../api.js'
import { usePartyOptions } from '../../app/choices.js'
import { loaded, mark } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import ConfirmView from '../../components/confirm.view.js'
import { useAct, useRpc } from '../../rpc.js'
import { partyKindWord, statusWord } from '../../words.js'
import LinkMemberView from './dialogs/link-member.view.js'
import PartyFormView from './dialogs/party-form.view.js'
import PartyView from './dialogs/party.view.js'
import PeopleView, { type PartyRow } from './people.view.js'

const tabs = [
	{ id: 'org', label: '조직도' },
	{ id: 'vendor', label: '거래처' },
]

/** What is done to the record that is open, and reading it. */
type Mode = 'view' | 'edit' | 'link' | 'forget' | 'unlink'

/** Whether a person record is one forgotten here: called what forgetting it called it. */
function forgotten(p: Party): boolean {
	return p.name === `익명 ${idStr(p.id).slice(0, 8)}`
}

export function People(): ReactNode {
	const c = useCatalog()
	const [tab, setTab] = useState('org')
	const [q, setQ] = useState('')
	const [adding, setAdding] = useState<string>()
	const [open, setOpen] = useState<{ id: string; mode: Mode }>()
	const holders = useRpc(HolderService.method.list, c.may(HolderService.method.list) ? { size: 500 } : null)
	const members = holders.data?.items ?? []
	// Memberships whose holder roster erased, which are leaving from then.
	const leaving = useMemo(() => new Set((holders.data?.items ?? []).filter((h) => h.dateLeft !== undefined).map((h) => idStr(h.id))), [holders.data])

	const teams = c.parties.filter((p) => p.kind === 'team' || p.kind === 'org')
	const people = c.parties.filter((p) => p.kind === 'person')
	const vendors = c.parties.filter((p) => p.kind === 'vendor')
	const match = (p: Party) => q === '' || p.name.includes(q) || p.email.includes(q) || p.code.includes(q)

	const person = (p: Party): PartyRow => ({
		id: idStr(p.id),
		name: p.name,
		about: [p.email, p.code].filter((v) => v !== '').join(' · '),
		login: p.holder === undefined ? undefined : leaving.has(idStr(p.holder.id)) ? { word: '떠나는 중', tone: 'warning' } : { word: '로그인 있음', tone: 'neutral' },
		note: p.holder === undefined ? '로그인 없음' : undefined,
	})
	// The members here that no person record is (D88): each taken off its
	// record by hand, until one is linked to it -- which signing in does not
	// do. Shown to whoever may link them (D89).
	const recordless = c.may(PartyService.method.linkMember) ? members.filter((h) => h.dateErased === undefined && !c.parties.some((p) => idStr(p.holder?.id) === idStr(h.id))) : []
	const party = open === undefined ? undefined : c.party(idBytes(open.id))

	return (
		<>
			<PeopleView
				count={`${people.length}명 · 팀 ${teams.filter((t) => t.kind === 'team').length}개`}
				roster={c.may(PartyService.method.add) ? { href: c.me.consoleUrl } : undefined}
				tabs={tabs}
				tab={tab}
				onTab={setTab}
				search={q}
				onSearch={setQ}
				recordless={recordless.map((h) => ({ id: idStr(h.id), name: h.name, login: `@${h.alias}` }))}
				teams={teams
					.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'ko') : a.kind === 'org' ? -1 : 1))
					.map((t) => ({
						id: idStr(t.id),
						name: t.name,
						kind: partyKindWord[t.kind] ?? t.kind,
						people: people.filter((p) => idStr(p.parentId) === idStr(t.id) && match(p)).map(person),
					}))
					.filter((t) => t.people.length > 0 || q === '')}
				loose={people.filter((p) => !teams.some((t) => idStr(t.id) === idStr(p.parentId)) && match(p)).map(person)}
				vendors={vendors.filter(match).map((v) => ({ id: idStr(v.id), name: v.name, about: [v.email, v.phone].filter((x) => x !== '').join(' · ') }))}
				anyVendor={vendors.length > 0}
				onOpen={(id) => setOpen({ id, mode: 'view' })}
				onAdd={c.may(PartyService.method.add) ? setAdding : undefined}
			/>
			{adding !== undefined && <PartyForm kind={adding} onClose={() => setAdding(undefined)} />}
			{open !== undefined && party !== undefined && <PartyDialog p={party} mode={open.mode} onMode={(mode) => setOpen({ id: open.id, mode })} onClose={() => setOpen(undefined)} />}
		</>
	)
}

function PartyForm(props: { kind: string; p?: Party; onClose: () => void }): ReactNode {
	const act = useAct()
	const teams = usePartyOptions(['team', 'org'])
	const { p, kind } = props
	return (
		<PartyFormView
			title={p === undefined ? `${partyKindWord[kind]} 추가` : `${p.name} 수정`}
			kind={kind}
			party={{ name: p?.name ?? '', parent: idStr(p?.parentId), email: p?.email ?? '', phone: p?.phone ?? '', code: p?.code ?? '', desc: p?.desc ?? '' }}
			teams={teams}
			onClose={props.onClose}
			onSubmit={async ({ parent, ...v }) =>
				p === undefined
					? (await act(PartyService.method.add, { ...v, kind, parentId: parent === '' ? undefined : idBytes(parent) }, { ok: '추가했습니다.' })) !== undefined
					: (await act(
							PartyService.method.update,
							{ ref: ref(p.id), ...v, parentId: parent === '' ? new Uint8Array() : idBytes(parent), parentNull: parent === '' },
							{ ok: '수정했습니다.' },
						)) !== undefined
			}
		/>
	)
}

function PartyDialog(props: { p: Party; mode: Mode; onMode: (mode: Mode) => void; onClose: () => void }): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const { p, mode, onMode, onClose } = props
	const holds = useRpc(AssetService.method.search, p.kind === 'vendor' ? null : { custodian: ref(p.id), size: 100 })
	const person = p.kind === 'person'
	const self = idStr(c.me.party?.id) === idStr(p.id)
	// What was asked and not done goes back to the record; what was done, to the list.
	const done = useRef(false)
	const asked = () => (done.current ? onClose() : onMode('view'))

	switch (mode) {
		case 'edit':
			return <PartyForm kind={p.kind} p={p} onClose={onClose} />
		case 'link':
			return <LinkMember p={p} onClose={onClose} />
		case 'forget':
			return (
				<ConfirmView
					action="개인정보 삭제"
					danger
					question={`${p.name}의 이름, 연락처를 지우고 익명으로 바꿉니다. 이력의 기록은 '익명'으로 남습니다. 되돌릴 수 없습니다.`}
					onClose={asked}
					onYes={async () => (done.current = (await act(PartyService.method.pseudonymize, { ref: ref(p.id) }, { ok: '익명으로 바꿨습니다.' })) !== undefined)}
				/>
			)
		case 'unlink':
			return (
				<ConfirmView
					action="구성원 연결 끊기"
					question={`${p.name}에서 구성원을 떼어 냅니다. 기록과 이력은 남고, 그 구성원은 다른 사람 기록과 이을 때까지 사람 기록이 없습니다.`}
					onClose={asked}
					onYes={async () => (done.current = (await act(PartyService.method.unlinkMember, { ref: ref(p.id) }, { ok: '끊었습니다.' })) !== undefined)}
				/>
			)
		case 'view':
			return (
				<PartyView
					name={p.name}
					facts={[
						{ label: '구분', value: partyKindWord[p.kind] ?? p.kind },
						{ label: '소속', value: c.called(p.parentId) || '-' },
						{ label: '이메일', value: p.email || '-' },
						{ label: '전화', value: p.phone || '-' },
						...(person
							? [
									{ label: '사번', value: p.code || '-' },
									{ label: '로그인', value: p.holder !== undefined ? '있음' : '없음' },
								]
							: []),
					]}
					holds={p.kind === 'vendor' ? undefined : loaded(holds, (d) => d.items.map((a) => ({ id: idStr(a.id), tag: a.tag, name: a.name, state: mark(statusWord, a.status) })))}
					onClose={onClose}
					onEdit={c.may(PartyService.method.update) ? () => onMode('edit') : undefined}
					onForget={person && !self && c.may(PartyService.method.pseudonymize) ? () => onMode('forget') : undefined}
					onLink={person && p.holder === undefined && !forgotten(p) && c.may(PartyService.method.linkMember) ? () => onMode('link') : undefined}
					onUnlink={person && p.holder !== undefined && !self && c.may(PartyService.method.unlinkMember) ? () => onMode('unlink') : undefined}
				/>
			)
	}
}

/**
 * A member made by hand the person record `p` is (D88): one whose first
 * sign-in found none of the records it could be, or the wrong one. A member
 * that is another record's leaves it.
 */
function LinkMember(props: { p: Party; onClose: () => void }): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const members = useRpc(HolderService.method.list, { size: 500 })
	const recordOf = new Map(c.parties.filter((x) => x.holder !== undefined).map((x) => [idStr(x.holder?.id), x.name]))
	return (
		<LinkMemberView
			name={props.p.name}
			members={(members.data?.items ?? [])
				.filter((h) => h.dateErased === undefined)
				.map((h) => {
					const record = recordOf.get(idStr(h.id))
					return { value: idStr(h.id), label: `${h.name} (@${h.alias}) — ${record ?? '사람 기록 없음'}`, record }
				})}
			onClose={props.onClose}
			onSubmit={async (member) =>
				(await act(PartyService.method.linkMember, { ref: ref(props.p.id), holder: ref(idBytes(member)) }, { ok: '이었습니다.' })) !== undefined
			}
		/>
	)
}
