import { dialog, example, nothing, saved, type Examples } from '../../app/example.js'
import BannerView from './banner.view.js'
import BookableView from './dialogs/bookable.view.js'
import ModelView from './dialogs/model.view.js'
import StatementView from './dialogs/statement.view.js'
import TypeView from './dialogs/type.view.js'
import SettingsView from './settings.view.js'
import AccessView from './tabs/access.view.js'
import AuditView from './tabs/audit.view.js'
import BookablesView from './tabs/bookables.view.js'
import CreditView from './tabs/credit.view.js'
import EventsView from './tabs/events.view.js'
import KeepView from './tabs/keep.view.js'
import LabelsView from './tabs/labels.view.js'
import LinesView from './tabs/lines.view.js'
import ModelsView from './tabs/models.view.js'
import NameView from './tabs/name.view.js'
import OfferView from './tabs/offer.view.js'
import PayerView from './tabs/payer.view.js'
import PlaceView from './tabs/place.view.js'
import ReviewsView from './tabs/reviews.view.js'
import StatementsView from './tabs/statements.view.js'
import TypesView from './tabs/types.view.js'
import UsageView from './tabs/usage.view.js'

const kinds = [
	{ value: 'item', label: '물품' },
	{ value: 'space', label: '공간' },
]
const types = [
	{ value: '1', label: '노트북' },
	{ value: '2', label: '모니터' },
]
const month = '2027년 3월'
const lines = [
	{ id: '1', what: '활성 자산', used: '1,200개', free: '프로모션 500개', pooled: '700 자산·월', paid: '0개', amount: '0원' },
	{ id: '2', what: '구성원', used: '12명', free: '5명', pooled: '-', paid: '7명', amount: '7,000원' },
	{ id: '3', what: '첨부 저장량', corrects: '2027. 2. 1. – 2027. 2. 28.', used: '3.4 GB', free: '1 GB', pooled: '-', paid: '2.4 GB', amount: '1,200원' },
]

export const examples: Examples = {
	'./settings.view.tsx': example(SettingsView, {
		tabs: [
			{ id: 'types', label: '유형' },
			{ id: 'models', label: '모델' },
			{ id: 'bookables', label: '예약 자원' },
			{ id: 'labels', label: '라벨' },
			{ id: 'events', label: '작업 기록' },
			{ id: 'audit', label: '감사 기록' },
			{ id: 'access', label: '접속기록' },
			{ id: 'workspace', label: '워크스페이스' },
			{ id: 'billing', label: '결제' },
		],
		tab: 'types',
		onTab: nothing,
	}),
	'./banner.view.tsx': example(BannerView, {
		tone: 'danger',
		title: '이 워크스페이스에는 결제 담당이 없습니다.',
		text: '2027. 4. 30.부터 제한되어 자산 등록, 첨부 올리기처럼 청구되는 것을 늘리는 일을 할 수 없게 됩니다.',
		go: { href: '/settings?tab=billing', label: '결제 담당 정하기 →' },
	}),
	'./tabs/types.view.tsx': example(TypesView, {
		types: [
			{ id: '1', name: '노트북', kind: '물품', attributes: 'CPU, 메모리, 저장장치', version: 'v3' },
			{ id: '2', name: '회의실', kind: '공간', attributes: '인원', version: 'v1' },
			{ id: '3', name: '의자', kind: '물품', attributes: '', version: 'v1' },
		],
		onAdd: nothing,
		onOpen: nothing,
	}),
	'./dialogs/type.view.tsx': example(TypeView, {
		...dialog,
		was: {
			name: '노트북',
			kind: 'item',
			attributes: [
				{ key: 'ram', label: '메모리', type: 'number', unit: 'GB', options: '', required: true },
				{ key: 'color', label: '색상', type: 'enum', unit: '', options: '은색, 검정', required: false },
			],
		},
		kinds,
		forms: [
			{ value: 'text', label: '글' },
			{ value: 'number', label: '숫자' },
			{ value: 'enum', label: '선택' },
		],
	}),
	'./tabs/models.view.tsx': example(ModelsView, {
		models: [
			{ id: '1', name: 'Apple MacBook Pro 14', code: 'MX2E3KH/A', type: '노트북' },
			{ id: '2', name: 'Epson EB-FH52', code: '', type: '주변기기' },
		],
		onAdd: nothing,
		onOpen: nothing,
	}),
	'./dialogs/model.view.tsx': example(ModelView, { ...dialog, title: '모델 추가', was: { maker: '', name: '', code: '', type: '', rackUnits: '' }, types }),
	'./tabs/bookables.view.tsx': example(BookablesView, {
		bookables: [
			{ id: '1', name: '대회의실', tag: 'SP-010', rules: '승인 필요 · 월화수목금 8–20시 · 그룹 대회의실', off: false },
			{ id: '2', name: '공용 카메라', tag: 'GR-001', rules: '4개 · 언제나', off: true },
		],
		onOpen: nothing,
	}),
	'./dialogs/bookable.view.tsx': example(BookableView, {
		...dialog,
		was: { enabled: true, approval: false, days: [1, 2, 3, 4, 5], from: '8', to: '20', min: '15', max: '8', before: '0', after: '10', horizon: '90', units: '1', group: '' },
		pool: false,
	}),
	'./tabs/labels.view.tsx': example(LabelsView, { print: '/labels/print?count=24' }),
	'./tabs/events.view.tsx': example(EventsView, {
		events: {
			data: [
				{ id: '1', when: '2027. 3. 24. 오전 10:12', kind: 'asset.move', what: 'NB-001 업무용 노트북을 창고로 옮김', why: '자리 정리' },
				{ id: '2', when: '2027. 3. 24. 오전 9:30', kind: 'type.add', what: '유형 노트북을 만듦', why: '' },
			],
		},
		page: 0,
		more: true,
		onPage: nothing,
	}),
	'./tabs/audit.view.tsx': example(AuditView, {
		writes: {
			data: [
				{ id: '1', when: '2027. 3. 24. 오전 10:12', who: '홍길동', action: 'AssetService/Move' },
				{ id: '2', when: '2027. 3. 24. 오전 9:30', who: '시스템', action: 'TenantService/Add' },
			],
		},
		page: 1,
		more: false,
		onPage: nothing,
	}),
	'./tabs/access.view.tsx': example(AccessView, {
		month,
		onMonth: nothing,
		onReload: nothing,
		filters: { actor: '', subject: '', kind: '' },
		onFilter: nothing,
		options: { actor: [{ value: '', label: '모든 구성원' }], subject: [{ value: '', label: '모든 사람' }], kind: [{ value: '', label: '모든 종류' }] },
		record: {
			data: {
				calls: 128,
				downloads: 1,
				refused: 0,
				rows: [
					{ id: '1', when: '2027. 3. 24. 오전 10:12', who: '홍길동', kind: '조회', action: 'PartyService/List', whose: '김하나, 이두리 외 48건', from: '192.0.2.10', result: '성공', why: '' },
					{ id: '2', when: '2027. 3. 24. 오전 9:30', who: '홍길동', kind: '내려받기', action: 'AssetService/Export', whose: '김하나', from: '192.0.2.10', result: '성공', why: '3월 자산 실사' },
				],
			},
		},
		page: 0,
		more: true,
		onPage: nothing,
	}),
	'./tabs/reviews.view.tsx': example(ReviewsView, {
		month,
		reviews: {
			data: [{ id: '1', period: '2027. 2. 1. – 2027. 2. 28.', who: '홍길동', when: '2027. 3. 2. 오전 9:30', calls: 412, downloads: 2, refused: 0, found: '이상 없음. 내려받기 2건 모두 사유 확인' }],
		},
		onReview: saved,
	}),
	'./tabs/name.view.tsx': example(NameView, { name: '연구지원팀 장비', called: '연구지원팀 장비', address: 'example', peopleIn: (v) => (v.includes('홍길동') ? ['홍길동'] : []), onSave: async () => {} }),
	'./tabs/place.view.tsx': example(PlaceView, {
		place: { timezone: '', currency: 'KRW', noShow: '15', unchecked: false },
		timezones: [
			{ value: '', label: '기본값 (Asia/Seoul)' },
			{ value: 'Asia/Tokyo', label: 'Asia/Tokyo' },
		],
		currencies: [
			{ value: '', label: '기본값' },
			{ value: 'KRW', label: 'KRW' },
		],
		onSave: async () => {},
	}),
	'./tabs/keep.view.tsx': example(KeepView, {
		keep: { history: '365', access: '', restore: '' },
		onChange: nothing,
		restoreNow: '30일',
		now: { data: '접속기록은 지금 2년 보관합니다. 법이 정한 1년보다 짧게 둘 수 없습니다.' },
		foreseen: { data: ['저장하면 2027. 4. 23.부터 1년보다 오래된 이력이 지워집니다: 위치 기록 12건, 작업 기록 40건 (지금 있는 이력으로 셈).'] },
		onSave: async () => {},
	}),
	'./tabs/payer.view.tsx': example(PayerView, {
		payer: {
			data: {
				known: true,
				facts: [
					{ label: '지금 내는 사람', value: '홍길동 · 2027. 1. 1.부터' },
					{ label: '제안', value: '김하나 · 2027. 3. 20.에 제안함' },
				],
				collection: { word: '결제 실패, 다시 시도 중', tone: 'danger' },
				asks: '결제가 실패해 다시 시도하고 있습니다.',
				troubles: ['이 워크스페이스를 청구한 청구서의 2027. 3. 1.에 결제가 실패했습니다. 결제수단을 바꿔 주세요. 결제 담당이 정리할 수 있습니다.'],
			},
		},
	}),
	'./tabs/offer.view.tsx': example(OfferView, {
		members: [
			{ value: '1', label: '김하나' },
			{ value: '2', label: '홍길동 (나)' },
		],
		mine: false,
		onOffer: saved,
	}),
	'./tabs/credit.view.tsx': example(CreditView, {
		credits: [
			{ id: '1', text: '70,000원 남음 (100,000원 중, 2027. 10. 31.까지)', soon: false },
			{ id: '2', text: '5,000원 남음 (5,000원 중, 2027. 4. 10.까지)', soon: true },
		],
	}),
	'./tabs/lines.view.tsx': example(LinesView, { lines }),
	'./tabs/usage.view.tsx': example(UsageView, {
		usage: {
			data: {
				period: '2027. 3. 1. – 2027. 3. 31.',
				asOf: '2027. 3. 24. 오전 9:00',
				gifts: [
					{ id: '1', text: '프로모션 무료량: 활성 자산 +500개 (2027. 8. 31.까지)', out: false },
					{ id: '2', text: '사용량 크레딧: 300 자산·월 남음 (10,000 자산·월 중, 2027. 12. 31.까지).', out: true },
				],
				lines,
				total: '8,200원',
				credit: '70,000원',
			},
		},
	}),
	'./tabs/statements.view.tsx': example(StatementsView, {
		statements: { data: [{ id: '1', period: '2027. 2. 1. – 2027. 2. 28.', total: '8,200원', closed: '2027. 3. 1.' }] },
		onOpen: nothing,
	}),
	'./dialogs/statement.view.tsx': example(StatementView, { period: '2027. 2. 1. – 2027. 2. 28.', lines, total: '8,200원', closed: '2027. 3. 1.', onClose: nothing }),
}
