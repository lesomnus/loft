import { example, nothing, type Examples } from '../../app/example.js'
import SpacesView from './spaces.view.js'
import DiffView from './tabs/diff.view.js'
import NowView from './tabs/now.view.js'
import ThenView from './tabs/then.view.js'

export const examples: Examples = {
	'./spaces.view.tsx': example(SpacesView, {
		tabs: [
			{ id: 'now', label: '지금' },
			{ id: 'then', label: '시점 이동' },
			{ id: 'diff', label: '변화 비교' },
		],
		tab: 'then',
		onTab: nothing,
		root: { value: '1', options: [{ value: '1', label: '본사' }], onChange: nothing },
	}),
	'./tabs/now.view.tsx': example(NowView, {
		spaces: [
			{ id: '1', name: '본사', path: '본사', type: '건물' },
			{ id: '2', name: '3층', path: '본사 › 3층', type: '층', parent: '1' },
			{ id: '3', name: '회의실 A', path: '본사 › 3층 › 회의실 A', type: '회의실', parent: '2' },
		],
		picked: '3',
		onPick: nothing,
		contents: {
			path: '본사 › 3층 › 회의실 A',
			about: '수용 인원 8',
			total: 2,
			items: {
				data: [
					{ id: '4', tag: 'PJ-001', name: '빔프로젝터', note: '', state: { word: '수리중', tone: 'warning' } },
					{ id: '5', tag: 'KT-001', name: '촬영 키트', note: '키트 · 홍길동', state: { word: '사용중', tone: 'success' } },
				],
			},
		},
	}),
	'./tabs/then.view.tsx': example(ThenView, {
		at: '2025-12-30T09:00',
		onAt: nothing,
		known: '',
		onKnown: nothing,
		rows: {
			data: [
				{ id: '1', tag: 'SP-01', name: '본사', space: true, note: '' },
				{ id: '2', tag: 'SP-02', name: '서버실', space: true, parent: '1', note: '' },
				{ id: '3', tag: 'RK-001', name: '랙', space: false, parent: '2', note: '' },
				{ id: '4', tag: 'SV-001', name: '서버', space: false, parent: '3', note: '장착 · U4–5 · 손상' },
			],
		},
	}),
	'./tabs/diff.view.tsx': example(DiffView, {
		from: '2026-10-01T09:00',
		onFrom: nothing,
		to: '2026-12-30T09:00',
		onTo: nothing,
		changes: {
			data: [
				{ key: '1', id: '1', tag: 'NB-001', name: '업무용 노트북', what: { word: '바뀜', tone: 'warning' }, field: '사용자', before: '홍길동', after: '김하나' },
				{ key: '2', id: '2', tag: 'PJ-001', name: '빔프로젝터', what: { word: '들어옴', tone: 'success' }, field: '위치', before: '', after: '회의실 A' },
			],
		},
	}),
}
