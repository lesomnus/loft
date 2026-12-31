import { dialog, example, nothing, saved, type Examples } from '../../app/example.js'
import EntryView from './dialogs/entry.view.js'
import NewReservationView from './dialogs/new-reservation.view.js'
import NotesView, { type Note } from './notes.view.js'
import ReservationsView from './reservations.view.js'
import ApprovalsView from './tabs/approvals.view.js'
import BookingsView from './tabs/bookings.view.js'
import CalendarView from './tabs/calendar.view.js'
import type { CalendarDay } from './week-calendar.js'

const confirmed = { word: '확정', tone: 'success' } as const
const requested = { word: '승인 대기', tone: 'warning' } as const

const notes: Note[] = [
	{
		title: '구성품 충돌',
		items: [{ id: '1', text: "PJ-001 빔프로젝터 (1. 6. 오전 10:00 – 오후 12:00): '제품 발표' 예약이(가) 잡고 있습니다." }],
		more: ['키트에 나중에 더해진 구성품입니다. 비면 이 예약이 잡습니다.'],
	},
	{
		title: '나가 있는 자산',
		items: [{ id: '2', text: 'CM-001 카메라: 1. 6. 오전 11:00까지 대여 중입니다', href: '/custody/1' }],
		more: ['이 예약의 시간과 겹칩니다. 돌아오기 전에는 수령할 때 건넬 수 없습니다.'],
	},
]

const closed = [
	{ kind: 'closed', from: 0, to: 480, time: '00:00–08:00', text: '운영 시간 외' },
	{ kind: 'closed', from: 1200, to: 1440, time: '20:00–24:00', text: '운영 시간 외' },
] as const
const days: CalendarDay[] = ['월', '화', '수', '목', '금', '토', '일'].map((w, i) => ({
	key: `2026-01-0${5 + i}`,
	short: `1. ${5 + i}. (${w})`,
	name: `1월 ${5 + i}일 ${w}요일`,
	today: i === 1,
	bookings: [],
	busy: i < 5 ? [...closed] : [{ kind: 'closed', from: 0, to: 1440, time: '종일', text: '운영 시간 외' }],
}))
days[0].bookings = [{ id: '1', from: 600, to: 660, time: '10:00–11:00', name: '주간 회의', what: '대회의실', who: '홍길동', state: confirmed, look: 'mine' }]
days[1].bookings = [
	{ id: '2', from: 840, to: 960, time: '14:00–16:00', name: '전사 타운홀', what: '대회의실', who: '김하나', state: requested, look: 'waiting' },
	{ id: '3', from: 870, to: 1020, time: '14:30–17:00', name: '제품 촬영', what: '촬영 키트 (키트)', who: '이두리', state: confirmed, look: 'others', wrong: '구성품 충돌' },
]
days[2].bookings = [{ id: '4', from: 540, to: 600, time: '09:00–10:00', name: '면접', what: '소회의실', who: '김하나', state: { word: '이용 중', tone: 'info' }, look: 'now' }]
days[3].busy = [...days[3].busy, { kind: 'other', from: 540, to: 720, time: '09:00–12:00', text: '정비' }]
days[4].busy = [...days[4].busy, { kind: 'out', from: 540, to: 1080, time: '09:00–18:00', text: '대여 중' }]

export const examples: Examples = {
	'./reservations.view.tsx': example(ReservationsView, {
		tabs: [
			{ id: 'calendar', label: '캘린더' },
			{ id: 'mine', label: '내 예약' },
			{ id: 'approve', label: '승인' },
			{ id: 'all', label: '전체 목록' },
		],
		tab: 'calendar',
		onTab: nothing,
		onAdd: nothing,
	}),
	'./tabs/calendar.view.tsx': example(CalendarView, {
		resources: [
			{ value: '', label: '모든 예약 자원' },
			{ value: '1', label: '대회의실' },
		],
		resource: '',
		onResource: nothing,
		week: '2026. 1. 5. – 2026. 1. 11.',
		onWeek: nothing,
		days: { data: days },
		onOpen: nothing,
		onSlot: nothing,
	}),
	'./tabs/bookings.view.tsx': example(BookingsView, {
		title: '내 예약 (지난 30일 ~ 앞으로 90일)',
		bookings: {
			data: [
				{ id: '1', when: '1. 5. 오전 10:00 – 오전 11:00', what: '대회의실', name: '주간 회의', who: '홍길동', state: confirmed },
				{ id: '3', when: '1. 6. 오후 2:30 – 오후 5:00', what: '촬영 키트 (키트)', name: '제품 촬영', who: '홍길동', state: confirmed, wrong: '구성품 충돌' },
			],
		},
		onOpen: nothing,
	}),
	'./tabs/approvals.view.tsx': example(ApprovalsView, {
		requests: {
			data: [
				{ id: '2', name: '전사 타운홀', when: '1. 6. 오후 2:00 – 오후 4:00', what: '대회의실', who: '김하나', notes: [] },
				{ id: '5', name: '제품 발표', when: '1. 7. 오전 9:00 – 오후 12:00', what: '촬영 키트 (키트)', who: '이두리', notes },
			],
		},
		onOpen: nothing,
		onApprove: async () => {},
		onReject: async () => {},
	}),
	'./notes.view.tsx': example(NotesView, { notes }),
	'./dialogs/entry.view.tsx': example(EntryView, {
		name: '제품 촬영',
		state: confirmed,
		when: '1. 6. 오후 2:30 – 1. 6. 오후 5:00',
		what: '촬영 키트 (키트)',
		who: '홍길동',
		repeat: '매주 4회',
		notes,
		history: {
			data: [
				{ id: '1', when: '1. 5. 오후 3:00', who: '김하나', cause: 'PJ-001 키트에 더함', said: [{ id: 'a', what: '예약이 기다림: 제품 촬영' }] },
				{ id: '2', when: '1. 5. 오전 11:00', who: '김하나', said: [{ id: 'b', what: '예약 승인: 제품 촬영', why: '홍보용' }] },
				{ id: '3', when: '1. 4. 오전 9:00', who: '홍길동', said: [{ id: 'c', what: '예약: 촬영 키트 01-06 14:30' }] },
			],
		},
		onPickup: nothing,
		onCancel: saved,
		onCancelSeries: saved,
		onClose: nothing,
	}),
	'./dialogs/new-reservation.view.tsx': example(NewReservationView, {
		resources: [
			{ value: '1', label: '대회의실', rules: '관리자 승인이 필요한 자원입니다. 최대 4시간.' },
			{ value: '2', label: '카메라 (물품)', gone: '불용' },
		],
		repeats: [
			{ value: '', label: '반복 없음' },
			{ value: 'FREQ=WEEKLY;COUNT=4', label: '매주 4회' },
		],
		parties: [{ value: '1', label: '홍길동 · 개발팀 (사람)' }],
		overrides: true,
		draft: { resource: '1', from: '2026-01-06T14:00', to: '2026-01-06T15:00' },
		...dialog,
	}),
}
