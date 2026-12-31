import { assetSearch, dialog, example, nothing, type Examples } from '../../app/example.js'
import CustodiesView from './custodies.view.js'
import CustodyView from './custody.view.js'
import ExtendView from './dialogs/extend.view.js'
import NewCustodyView from './dialogs/new-custody.view.js'
import ReturnView from './dialogs/return.view.js'

const out = { word: '진행 중', tone: 'warning' } as const

export const examples: Examples = {
	'./custodies.view.tsx': example(CustodiesView, {
		custodies: {
			data: [
				{ id: '1', who: '홍길동', kind: '대여', issued: '2026. 12. 1.', due: '2026. 12. 8. 오후 6:00', late: true, state: { word: '연체', tone: 'danger' }, desc: '출장용' },
				{ id: '2', who: '김하나', kind: '지급', issued: '2026. 11. 2.', late: false, acknowledged: '2026. 11. 2.', state: out, desc: '입사 지급' },
			],
		},
		status: 'open',
		onStatus: nothing,
		overdue: false,
		onOverdue: nothing,
		page: 0,
		pages: 1,
		onPage: nothing,
		onAdd: nothing,
	}),
	'./custody.view.tsx': example(CustodyView, {
		kind: '대여',
		who: '홍길동',
		state: out,
		facts: [
			{ label: '받은 사람', value: '홍길동' },
			{ label: '건넨 날', value: '2026. 12. 1. 오전 9:00' },
			{ label: '반납 기한', value: '2026. 12. 8. 오후 6:00' },
			{ label: '인수 확인', value: '대기' },
			{ label: '반납', value: '-' },
			{ label: '메모', value: '출장용' },
		],
		lines: {
			data: [
				{ id: '1', name: 'NB-001 업무용 노트북', href: '/assets/1', condition: '건넬 때 양호', state: { word: '사용 중', tone: 'warning' } },
				{ id: '2', name: 'USB-C 케이블 × 3', state: { word: '반납 2026. 12. 3.', tone: 'success' } },
			],
		},
		onAcknowledge: nothing,
		onExtend: nothing,
		onReturn: nothing,
	}),
	'./dialogs/extend.view.tsx': example(ExtendView, dialog),
	'./dialogs/return.view.tsx': example(ReturnView, {
		...dialog,
		lines: [
			{ id: '1', name: 'NB-001 업무용 노트북', left: 1, counted: false },
			{ id: '2', name: 'USB-C 케이블', left: 3, counted: true },
		],
		conditions: [{ value: 'good', label: '양호' }],
		spaces: [{ value: '1', label: '본사 › 4층 › 창고' }],
	}),
	'./dialogs/new-custody.view.tsx': example(NewCustodyView, {
		...dialog,
		party: '',
		due: '',
		parties: [{ value: '1', label: '홍길동 · 개발팀 (사람)' }],
		choices: [{ label: '회의용 카메라에서 1개', hint: '다른 것으로 바꾸려면 상자를 고르세요.', options: [{ value: '1', label: 'CM-001 촬영용 카메라' }] }],
		assets: [{ id: '1', name: 'CM-001 촬영용 카메라', held: false }],
		onAssets: nothing,
		search: assetSearch,
		booked: [{ id: '1', text: "CM-001 촬영용 카메라: '제품 촬영' 1. 7. 오후 2:00 – 오후 6:00" }],
		onUntil: nothing,
		stocks: [{ value: '1', name: 'USB-C 케이블', label: 'USB-C 케이블 (20개)' }],
	}),
}
