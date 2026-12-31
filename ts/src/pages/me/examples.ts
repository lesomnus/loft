import { example, nothing, type Examples } from '../../app/example.js'
import MeView from './me.view.js'

const inUse = { word: '사용중', tone: 'success' } as const

export const examples: Examples = {
	'./me.view.tsx': example(MeView, {
		name: '홍길동',
		login: 'gildong-hong',
		email: 'gildong@example.com',
		team: '디자인팀',
		workspace: '예시 회사',
		manage: 'https://id.example.com/',
		leave: 'https://id.example.com/#leave',
		mail: true,
		onMail: nothing,
		waiting: { data: [{ id: '1', what: '지급 · 2026. 1. 4.', memo: '입사 지급' }] },
		onAcknowledge: async () => {},
		assets: {
			data: [
				{ id: '1', tag: 'NB-001', name: '업무용 노트북', state: inUse },
				{ id: '2', tag: 'MN-001', name: '27인치 모니터', state: inUse },
			],
		},
		loans: { data: [{ id: '2', name: '촬영 키트', due: '2026. 1. 9. 오후 6:00' }] },
	}),
}
