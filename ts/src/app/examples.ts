import { example, nothing, type Examples } from './example.js'
import ShellView from './shell.view.js'

export const examples: Examples = {
	'./shell.view.tsx': example(ShellView, {
		workspace: '예시 회사',
		name: '홍길동',
		places: [
			{ href: '/', label: '대시보드', icon: 'dashboard' },
			{ href: '/assets', label: '자산', icon: 'asset' },
			{ href: '/spaces', label: '공간', icon: 'place' },
			{ href: '/reservations', label: '예약', icon: 'calendar' },
			{ href: '/settings', label: '설정', icon: 'settings' },
		],
		at: '/assets',
		unread: 3,
		theme: 'system',
		onTheme: nothing,
		onSearch: nothing,
		onSignOut: nothing,
	}),
}
