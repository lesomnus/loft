import { dialog, example, nothing, type Examples } from '../../app/example.js'
import LinkMemberView from './dialogs/link-member.view.js'
import PartyFormView from './dialogs/party-form.view.js'
import PartyView from './dialogs/party.view.js'
import PeopleView from './people.view.js'

const signsIn = { word: '로그인 있음', tone: 'neutral' } as const

export const examples: Examples = {
	'./people.view.tsx': example(PeopleView, {
		count: '3명 · 팀 1개',
		roster: { href: 'https://roster.example.com' },
		tabs: [
			{ id: 'org', label: '조직도' },
			{ id: 'vendor', label: '거래처' },
		],
		tab: 'org',
		onTab: nothing,
		search: '',
		onSearch: nothing,
		recordless: [{ id: '1', name: '김하나', login: '@hana-kim' }],
		teams: [
			{ id: '1', name: '본사', kind: '조직', people: [] },
			{
				id: '2',
				name: '개발팀',
				kind: '팀',
				people: [
					{ id: '1', name: '홍길동', about: 'gildong@example.com · E0001', login: signsIn },
					{ id: '2', name: '이두리', about: 'duri@example.com · E0002', login: { word: '떠나는 중', tone: 'warning' } },
				],
			},
		],
		loose: [{ id: '3', name: '박세나', about: '', note: '로그인 없음' }],
		vendors: [{ id: '4', name: '예시 상사', about: 'sales@example.com' }],
		anyVendor: true,
		onOpen: nothing,
		onAdd: nothing,
	}),
	'./dialogs/party.view.tsx': example(PartyView, {
		name: '홍길동',
		facts: [
			{ label: '구분', value: '사람' },
			{ label: '소속', value: '개발팀' },
			{ label: '이메일', value: 'gildong@example.com' },
			{ label: '전화', value: '-' },
			{ label: '사번', value: 'E0001' },
			{ label: '로그인', value: '있음' },
		],
		holds: { data: [{ id: '1', tag: 'NB-001', name: '업무용 노트북', state: { word: '사용중', tone: 'success' } }] },
		onClose: nothing,
		onEdit: nothing,
		onForget: nothing,
		onUnlink: nothing,
	}),
	'./dialogs/party-form.view.tsx': example(PartyFormView, {
		...dialog,
		title: '사람 추가',
		kind: 'person',
		party: { name: '', parent: '', email: '', phone: '', code: '', desc: '' },
		teams: [{ value: '1', label: '개발팀 (팀)' }],
	}),
	'./dialogs/link-member.view.tsx': example(LinkMemberView, {
		...dialog,
		name: '박세나',
		members: [{ value: '1', label: '홍길동 (@gildong) — 홍길동', record: '홍길동' }],
	}),
}
