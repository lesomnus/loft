import { assetSearch, dialog, example, nothing, type Examples } from '../../app/example.js'
import EditView from './dialogs/edit.view.js'
import FinishView from './dialogs/finish.view.js'
import NewWorkOrderView from './dialogs/new-work-order.view.js'
import OrderView from './dialogs/order.view.js'
import WorkView from './work.view.js'

const kinds = [{ value: 'repair', label: '수리' }]
const conditions = [{ value: 'good', label: '양호' }]
const statuses = [
	{ value: 'open', label: '접수' },
	{ value: 'in_progress', label: '진행 중' },
]
const going = { word: '진행 중', tone: 'warning' } as const
const asset = { id: '1', tag: 'NB-001', name: '업무용 노트북' }

export const examples: Examples = {
	'./work.view.tsx': example(WorkView, {
		orders: {
			data: [
				{ id: '1', kind: '수리', name: '배터리 교체', notes: [], asset, when: '2026. 12. 1. 오전 10:00', planned: true, cost: '120,000원', state: going },
				{ id: '2', kind: '점검', name: '소화기 정기 점검', notes: ['90일마다', '예약 막음'], asset: { id: '2', tag: 'SP-006', name: '창고' }, when: '접수 2026. 12. 3.', planned: false, state: { word: '접수', tone: 'warning' } },
			],
		},
		status: 'active',
		statuses: [{ value: 'active', label: '진행 중인 것' }],
		onStatus: nothing,
		page: 0,
		pages: 1,
		onPage: nothing,
		onOpen: nothing,
		addLabel: '작업 등록',
		onAdd: nothing,
	}),
	'./dialogs/new-work-order.view.tsx': example(NewWorkOrderView, {
		...dialog,
		decides: true,
		asset: '1',
		search: assetSearch,
		kinds,
		vendors: [{ value: '1', label: '예시 수리점' }],
		unit: '원',
		step: 1,
	}),
	'./dialogs/order.view.tsx': example(OrderView, {
		name: '배터리 교체',
		state: going,
		asset,
		facts: [
			{ label: '구분', value: '수리' },
			{ label: '일정', value: '2026. 12. 1. 오전 10:00' },
			{ label: '업체', value: '예시 수리점' },
			{ label: '비용', value: '120,000원' },
		],
		desc: '충전이 40%에서 멈춥니다.',
		onClose: nothing,
		onCancel: nothing,
		onEdit: nothing,
		onDone: nothing,
	}),
	'./dialogs/edit.view.tsx': example(EditView, {
		...dialog,
		order: { name: '배터리 교체', desc: '', status: 'in_progress', begins: '2026-12-01T10:00', ends: '', blocking: true, cost: '120000' },
		statuses,
		unit: '원',
		step: 1,
	}),
	'./dialogs/finish.view.tsx': example(FinishView, { ...dialog, how: 'done', cost: '120000', unit: '원', step: 1, conditions }),
}
