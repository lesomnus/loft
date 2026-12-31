import { dialog, example, nothing, type Examples } from '../../app/example.js'
import ChangeView from './dialogs/change.view.js'
import HistoryView from './dialogs/history.view.js'
import NewStockView from './dialogs/new-stock.view.js'
import StockView from './stock.view.js'

const spaces = [{ value: '1', label: '본사 › 4층 › 창고' }]

export const examples: Examples = {
	'./stock.view.tsx': example(StockView, {
		stocks: {
			data: [
				{ id: '1', name: 'A4 복사용지', model: 'A4 복사용지 (2500매)', where: '본사 › 4층 › 창고', quantity: '20 박스', threshold: '5', low: false },
				{ id: '2', name: 'AA 건전지', model: 'AA 건전지', where: '본사 › 4층 › 창고', quantity: '8 개', threshold: '12', low: true },
				{ id: '3', name: '마우스', model: 'Logitech M650 마우스', where: '본사 › 3층 › 개발팀 사무실', quantity: '6 개', threshold: '', low: false },
			],
		},
		modes: ['consume', 'receive', 'adjust', 'transfer', 'convert', 'history'],
		onOpen: nothing,
		onAdd: nothing,
	}),
	'./dialogs/change.view.tsx': example(ChangeView, { ...dialog, mode: 'transfer', name: 'AA 건전지', left: '48개', spaces }),
	'./dialogs/new-stock.view.tsx': example(NewStockView, { ...dialog, models: [{ value: '1', label: 'AA 건전지' }], spaces }),
	'./dialogs/history.view.tsx': example(HistoryView, {
		name: 'AA 건전지',
		order: 'newest',
		onOrder: nothing,
		movements: {
			data: [
				{ id: '1', when: '2026. 12. 2. 오전 9:00', what: '사용', change: '-4', out: true, balance: '44' },
				{ id: '2', when: '2026. 12. 1. 오전 9:00', what: '입고', change: '+48', out: false, balance: '48' },
			],
		},
		onClose: nothing,
	}),
}
