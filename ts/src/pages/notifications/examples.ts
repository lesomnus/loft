import { example, nothing, type Examples } from '../../app/example.js'
import NotificationsView from './notifications.view.js'

export const examples: Examples = {
	'./notifications.view.tsx': example(NotificationsView, {
		unread: 1,
		notices: {
			data: [
				{ id: '1', name: '승인 요청: 전사 타운홀', text: '확정된 홀드가 승인을 기다립니다', when: '3분 전', at: '2026. 1. 4. 오전 10:00', unread: true, href: '/reservations' },
				{ id: '2', name: '반납 기한이 지났습니다', text: '촬영 키트를 1월 3일까지 반납하기로 했습니다', when: '어제', at: '2026. 1. 3. 오후 6:00', unread: false, href: '/custody' },
				{ id: '3', name: '재고 부족: USB-C 케이블', text: '3개 남았습니다 (기준 10)', when: '3일 전', at: '2026. 1. 1. 오전 9:00', unread: false, href: '/stock' },
			],
		},
		onRead: nothing,
		onReadAll: async () => {},
	}),
}
