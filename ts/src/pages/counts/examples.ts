import { dialog, example, nothing, type Examples } from '../../app/example.js'
import CountView from './count.view.js'
import CountsView from './counts.view.js'
import NewCountView from './dialogs/new-count.view.js'
import ResolveView from './dialogs/resolve.view.js'

const going = { word: '진행 중', tone: 'warning' } as const
const undone = { word: '미처리', tone: 'warning' } as const
const spaces = [{ value: '1', label: '본사 › 4층 › 창고' }]

export const examples: Examples = {
	'./counts.view.tsx': example(CountsView, {
		counts: {
			data: [
				{ id: '1', name: '창고 12월 실사', where: '본사 › 4층 › 창고', started: '2026. 12. 1.', selfService: true, state: going },
				{ id: '2', name: '서버실 실사', where: '본사 › 지하 › 서버실', started: '2026. 9. 1.', selfService: false, state: { word: '종료', tone: 'neutral' } },
			],
		},
		order: 'newest',
		onOrder: nothing,
		page: 0,
		pages: 1,
		onPage: nothing,
		onAdd: nothing,
	}),
	'./count.view.tsx': example(CountView, {
		name: '창고 12월 실사',
		state: going,
		facts: '본사 › 4층 › 창고 · 시작 2026. 12. 1. 오전 9:00',
		figures: [
			{ filter: 'seen', label: '확인', value: 1, tone: 'success' },
			{ filter: 'misplaced', label: '위치 다름', value: 1, tone: 'warning' },
			{ filter: 'missing', label: '미발견', value: 0, tone: 'danger' },
			{ filter: 'unknown', label: '미등록', value: 1, tone: 'danger' },
			{ filter: 'open', label: '미처리', value: 2 },
		],
		filter: '',
		onFilter: nothing,
		findings: {
			data: [
				{ id: '1', kind: { word: '확인', tone: 'success' }, name: 'NB-001 업무용 노트북', href: '/assets/1', when: '2026. 12. 1. 오전 9:10', resolution: { word: '정상', tone: 'success' }, resolvable: false },
				{
					id: '2',
					kind: { word: '위치 다름', tone: 'warning' },
					name: 'PJ-001 빔프로젝터',
					href: '/assets/2',
					where: '장부 본사 › 3층 › 회의실 / 발견 본사 › 4층 › 창고',
					when: '2026. 12. 1. 오전 9:12',
					resolution: undone,
					resolvable: true,
				},
				{ id: '3', kind: { word: '미등록', tone: 'danger' }, name: '등록되지 않은 라벨', when: '2026. 12. 1. 오전 9:15', resolution: undone, resolvable: true },
			],
		},
		page: 0,
		pages: 1,
		onPage: nothing,
		scanning: { spaces, at: '', onAt: nothing, queued: 2, onFlush: nothing, onScan: nothing },
		onReconcile: nothing,
		onEnd: nothing,
		onResolve: nothing,
	}),
	'./dialogs/new-count.view.tsx': example(NewCountView, { ...dialog, spaces }),
	'./dialogs/resolve.view.tsx': example(ResolveView, {
		...dialog,
		what: 'CM-001 촬영용 카메라',
		hows: [
			{ value: 'lost', label: '분실 처리' },
			{ value: 'ignored', label: '무시' },
		],
		memberOf: [{ id: '1', name: 'KT-001 촬영 키트', required: true }],
	}),
}
