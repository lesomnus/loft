import { example, nothing, type Examples } from '../../app/example.js'
import ReportView from './report.view.js'
import ReportsView from './reports.view.js'
import CensusView from './tabs/census.view.js'
import CountsView from './tabs/counts.view.js'
import FlowView from './tabs/flow.view.js'
import LoansView from './tabs/loans.view.js'
import UsageView from './tabs/usage.view.js'

export const examples: Examples = {
	'./reports.view.tsx': example(ReportsView, {
		tabs: [
			{ id: 'assets', label: '자산 현황' },
			{ id: 'loans', label: '대여 현황' },
			{ id: 'bookings', label: '예약 이용률' },
			{ id: 'counts', label: '실사 결과' },
			{ id: 'stock', label: '재고 소모' },
		],
		tab: 'assets',
		onTab: nothing,
	}),
	'./report.view.tsx': example(ReportView, {
		title: '실사 결과',
		about: '기간 안에 시작한 실사마다 무엇을 찾았고 어떻게 처리했는지입니다.',
		detail: '위치 다름·미발견·미등록이 차이이고, 그 뒤의 숫자는 차이를 어떻게 처리했는지입니다. 분실 처리가 손실입니다.',
		onDownload: nothing,
		filters: [{ label: '기준', value: 'type', options: [{ value: 'type', label: '유형별' }], onChoose: nothing }],
		period: {
			days: { from: '2027-03-01', to: '2027-03-31' },
			onDays: nothing,
			quick: [
				{ label: '이번 달', days: { from: '2027-03-01', to: '2027-03-31' } },
				{ label: '지난달', days: { from: '2027-02-01', to: '2027-02-28' } },
			],
		},
		summary: '2027. 3. 1. ~ 2027. 3. 31.',
	}),
	'./tabs/census.view.tsx': example(CensusView, {
		places: true,
		statuses: ['주문', '사용중', '수리중', '분실', '불용', '폐기'],
		rows: [
			{ id: '1', name: '창고', path: '본사 › 3층 › ', tag: 'SP-012', total: '42', within: '42', counts: ['0', '38', '2', '1', '1', '0'] },
			{ id: '2', name: '3층', path: '본사 › ', tag: 'SP-003', total: '6', within: '128', counts: ['0', '6', '0', '0', '0', '0'] },
		],
		total: { id: 'total', name: '합계', path: '', tag: '', total: '48', within: '170', counts: ['0', '44', '2', '1', '1', '0'] },
	}),
	'./tabs/loans.view.tsx': example(LoansView, {
		rows: [
			{ id: '1', href: '/custody/1', who: '홍길동', kind: '대여', tag: 'CM-001', what: '공용 카메라', quantity: '1', issued: '2027. 3. 2.', due: '2027. 3. 20. 오후 6:00', late: '4일', acknowledged: true },
			{ id: '2', href: '/custody/2', who: '김하나', kind: '지급', tag: '', what: 'AA 건전지', quantity: '4 개', issued: '2027. 3. 10.', due: '-', acknowledged: false },
		],
	}),
	'./tabs/usage.view.tsx': example(UsageView, {
		rows: [
			{ id: '1', href: '/assets/1', tag: 'SP-010', name: '대회의실', units: 1, kind: '공간', reservations: '24', used: '20', noShows: '4', booked: '48.0', usedFor: '36.0', share: '75%', handed: '0', handedFor: '0.0' },
			{ id: '2', href: '/assets/2', tag: 'GR-001', name: '공용 태블릿', units: 4, kind: '그룹', reservations: '0', used: '0', noShows: '0', booked: '0.0', usedFor: '0.0', share: '-', handed: '3', handedFor: '72.5' },
		],
		total: { reservations: '24', used: '20', noShows: '4', booked: '48.0', usedFor: '36.0', share: '75%', handed: '3', handedFor: '72.5' },
	}),
	'./tabs/counts.view.tsx': example(CountsView, {
		columns: ['확인', '위치 다름', '미발견', '미등록', '옮김', '분실 처리', '무시', '미처리'],
		rows: [
			{
				id: '1',
				href: '/counts/1',
				name: '3월 창고 실사',
				scope: '창고',
				status: '진행 중',
				started: '2027. 3. 20.',
				numbers: [{ value: '38' }, { value: '2' }, { value: '3' }, { value: '0' }, { value: '2' }, { value: '1', tone: 'danger' }, { value: '0' }, { value: '2', tone: 'warning' }],
			},
		],
	}),
	'./tabs/flow.view.tsx': example(FlowView, {
		rows: [
			{
				id: '1',
				name: 'AA 건전지',
				unit: '개',
				where: '창고',
				opening: '40',
				received: '100',
				returned: '0',
				transferredIn: '0',
				consumed: '32',
				issued: '4',
				transferredOut: '10',
				converted: '0',
				adjusted: '-1',
				closing: '93',
			},
		],
	}),
}
