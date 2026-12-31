import { example, nothing, type Examples } from '../../app/example.js'
import DashboardView from './dashboard.view.js'

const inUse = { word: '사용중', tone: 'success' } as const

export const examples: Examples = {
	'./dashboard.view.tsx': example(DashboardView, {
		name: '홍길동',
		workspace: '예시 회사',
		figures: [
			{ label: '물품', value: 129, href: '/assets?kind=item' },
			{ label: '공간', value: 13, href: '/spaces' },
			{ label: '수리 중', value: 2, href: '/assets?status=in_repair', tone: 'warning' },
			{ label: '분실', value: 1, href: '/assets?status=lost', tone: 'danger' },
		],
		mine: {
			data: [
				{ id: '1', tag: 'NB-001', name: '업무용 노트북', state: inUse },
				{ id: '2', tag: 'MN-001', name: '27인치 모니터', state: inUse },
			],
		},
		unacknowledged: true,
		bookings: { data: [{ id: '1', name: '주간 회의', when: '1. 4. 오전 10:00', state: { word: '확정', tone: 'success' } }] },
		requests: { data: [{ id: '2', name: '전사 타운홀', when: '1. 7. 오후 4:00', who: '김하나' }] },
		onBooking: nothing,
		overdue: { data: [] },
		low: { data: [{ id: '1', name: 'USB-C 케이블', left: '3 / 10' }] },
		notices: { data: [{ id: '1', name: '승인 요청', text: '전사 타운홀 예약을 요청했습니다', when: '3분 전', unread: true }] },
		types: {
			data: [
				{ id: '1', name: '노트북', count: 55 },
				{ id: '2', name: '모니터', count: 50 },
				{ id: '3', name: '휴대폰', count: 10 },
			],
		},
		kinds: '물품 129 · 공간 13 · 키트 1',
	}),
}
