import { assetSearch, dialog, example, nothing, type Examples } from '../../app/example.js'
import AssetView from './asset.view.js'
import AssetsView from './assets.view.js'
import AssignView from './dialogs/assign.view.js'
import BindView from './dialogs/bind.view.js'
import BookableView from './dialogs/bookable.view.js'
import ChangeView from './dialogs/change.view.js'
import CorrectView from './dialogs/correct.view.js'
import EraseView from './dialogs/erase.view.js'
import InstallView from './dialogs/install.view.js'
import MoveView from './dialogs/move.view.js'
import NewAssetView from './dialogs/new-asset.view.js'
import RelateView from './dialogs/relate.view.js'
import UploadView from './dialogs/upload.view.js'
import BookingsView from './tabs/bookings.view.js'
import FilesView from './tabs/files.view.js'
import HistoryView from './tabs/history.view.js'
import InsideView from './tabs/inside.view.js'
import LabelsView from './tabs/labels.view.js'
import RackView from './tabs/rack.view.js'
import WorkView from './tabs/work.view.js'

const inUse = { word: '사용중', tone: 'success' } as const
const spaces = [
	{ value: 'a', label: '본사 › 3층 › 개발팀 사무실' },
	{ value: 'b', label: '본사 › 4층 › 창고' },
]
const statuses = [
	{ value: 'active', label: '사용중' },
	{ value: 'disposed', label: '폐기' },
]
const conditions = [{ value: 'good', label: '양호' }]
const attributes = [
	{ key: 'cpu', label: 'CPU', type: 'text', unit: '', required: false, options: [] },
	{ key: 'memory', label: '메모리', type: 'number', unit: 'GB', required: true, options: [] },
]

export const examples: Examples = {
	'./assets.view.tsx': example(AssetsView, {
		assets: {
			data: {
				total: 3,
				rows: [
					{ id: '1', tag: 'NB-001', name: '업무용 노트북', what: '노트북 · Apple MacBook Pro 14', states: [inUse], where: '본사 › 3층 › 개발팀 사무실', who: '홍길동' },
					{ id: '2', tag: 'KT-001', name: '촬영 키트', kind: '키트', what: '키트', states: [inUse], where: '본사 › 4층 › 창고', who: '' },
					{
						id: '3',
						tag: 'PJ-001',
						name: '빔프로젝터',
						what: '주변기기 · Epson EB-FH52',
						states: [
							{ word: '수리중', tone: 'warning' },
							{ word: '고장', tone: 'danger' },
						],
						where: '본사 › 4층 › 창고',
						who: '',
					},
				],
			},
		},
		search: '',
		onSearch: nothing,
		filters: { kind: '', status: '', type: '', within: '' },
		onFilter: nothing,
		options: {
			kind: [{ value: '', label: '모든 종류' }],
			status: [{ value: '', label: '모든 상태' }],
			type: [{ value: '', label: '모든 유형' }],
			within: [{ value: '', label: '모든 위치' }],
		},
		picked: ['1'],
		onPick: nothing,
		page: 0,
		pages: 3,
		onPage: nothing,
		onExport: nothing,
		onAdd: nothing,
		onSheet: nothing,
	}),
	'./asset.view.tsx': example(AssetView, {
		tag: 'NB-001',
		name: '업무용 노트북',
		kind: '물품',
		states: [inUse, { word: '양호', tone: 'success' }],
		what: '노트북 · Apple MacBook Pro 14',
		facts: [
			{ label: '위치', value: '본사 › 3층 › 개발팀 사무실', href: '/assets/1' },
			{ label: '사용자', value: '홍길동' },
			{ label: '시리얼', value: 'SN31000000', code: true },
			{ label: '취득일', value: '2025. 1. 30.' },
		],
		desc: '',
		notes: [{ text: '보증 만료까지 60일 (2027-03-01)', tone: 'warning' }],
		print: '/labels/print',
		tabs: [
			{ id: 'timeline', label: '이력' },
			{ id: 'work', label: '작업' },
			{ id: 'files', label: '첨부' },
		],
		tab: 'timeline',
		onTab: nothing,
		onMove: nothing,
		onChange: nothing,
		onWork: nothing,
		workLabel: '작업 등록',
		onAssign: nothing,
		onErase: nothing,
	}),
	'./tabs/history.view.tsx': example(HistoryView, {
		entries: {
			data: [
				{ id: '1', kind: 'placement', what: 'SP-06 개발팀 사무실 안 (놓임) — 자리 배치', when: '2025. 2. 2. 오전 9:00', recorded: '관리자, 기록 2025. 2. 2. 오전 9:10', correctable: true },
				{ id: '2', kind: 'fact', what: '상태 = 사용중', when: '2025. 1. 30. 오전 9:00', recorded: '관리자, 기록 2025. 1. 30. 오전 9:10', corrected: '2025. 2. 1.', correctable: false },
			],
		},
		corrected: true,
		onCorrected: nothing,
		known: '',
		onKnown: nothing,
		onCorrect: nothing,
	}),
	'./dialogs/new-asset.view.tsx': example(NewAssetView, {
		...dialog,
		kinds: [{ value: 'item', label: '물품' }],
		types: [{ value: '1', label: '노트북', kind: 'item', attributes }],
		models: [{ value: '1', label: 'Apple MacBook Pro 14', type: '1' }],
		spaces,
	}),
	'./dialogs/move.view.tsx': example(MoveView, { ...dialog, tag: 'NB-001', spaces, hows: [{ value: 'located', label: '놓임' }], search: assetSearch }),
	'./dialogs/change.view.tsx': example(ChangeView, {
		...dialog,
		asset: { name: '업무용 노트북', tag: 'NB-001', status: 'active', condition: 'good', serial: 'SN31000000', desc: '', attributes: { cpu: 'M3', memory: '36' } },
		statuses,
		outOfUse: ['disposed'],
		conditions,
		attributes,
		memberOf: [{ id: '1', name: 'KT-001 촬영 키트', required: true }],
	}),
	'./dialogs/assign.view.tsx': example(AssignView, { ...dialog, parties: [{ value: '1', label: '개발팀' }] }),
	'./dialogs/relate.view.tsx': example(RelateView, { ...dialog, search: assetSearch }),
	'./dialogs/bookable.view.tsx': example(BookableView, { ...dialog, usual: { approval: false, hours: true, maxHours: '8', after: '0' }, pool: true }),
	'./dialogs/bind.view.tsx': example(BindView, dialog),
	'./dialogs/upload.view.tsx': example(UploadView, dialog),
	'./dialogs/correct.view.tsx': example(CorrectView, { ...dialog, what: '상태 = 사용중', since: '2025. 1. 30. 오전 9:00', from: '2025-01-30T09:00' }),
	'./dialogs/erase.view.tsx': example(EraseView, { ...dialog, tag: 'NB-001', name: '업무용 노트북' }),
	'./dialogs/install.view.tsx': example(InstallView, { ...dialog, unit: 12, search: assetSearch }),
	'./tabs/inside.view.tsx': example(InsideView, { items: { data: [{ id: '1', tag: 'CM-001', name: '촬영용 카메라', how: '구성품' }] }, total: 1, all: '/assets' }),
	'./tabs/bookings.view.tsx': example(BookingsView, {
		bookings: { data: [{ id: '1', name: '제품 촬영', when: '1. 7. 오후 2:00 – 오후 6:00', who: '김하나', state: { word: '확정', tone: 'success' }, wrong: '구성품 충돌' }] },
		calendar: '/reservations',
		onOpen: nothing,
	}),
	'./tabs/work.view.tsx': example(WorkView, { orders: { data: [{ id: '1', kind: '수리', name: '배터리 교체', when: '2026. 12. 1.', state: { word: '진행 중', tone: 'info' } }] } }),
	'./tabs/files.view.tsx': example(FilesView, { files: { data: [{ id: '1', name: '보증서.pdf', size: '120 KB', when: '2025. 1. 30.' }] }, onOpen: nothing, onUpload: nothing }),
	'./tabs/labels.view.tsx': example(LabelsView, {
		tag: 'NB-001',
		print: '/labels/print',
		labels: { data: [{ id: '1', code: '01a2c8db-8e5f', state: { word: '연결됨', tone: 'success' }, when: '2025. 1. 30.', bound: true }] },
		onUnbind: nothing,
		onVoid: nothing,
	}),
	'./tabs/rack.view.tsx': example(RackView, {
		size: 6,
		rack: {
			data: {
				units: [
					{ from: 6, to: 6 },
					{ from: 4, to: 5, asset: { id: '1', tag: 'SV-001', name: '서버' } },
					{ from: 3, to: 3 },
					{ from: 2, to: 2 },
					{ from: 1, to: 1 },
				],
				used: '2U 사용 · 장비 1대',
				loose: [],
			},
		},
		onInstall: nothing,
	}),
}
