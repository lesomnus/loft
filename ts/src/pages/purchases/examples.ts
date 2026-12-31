import { dialog, example, nothing, type Examples } from '../../app/example.js'
import NewPurchaseView from './dialogs/new-purchase.view.js'
import PurchaseView from './dialogs/purchase.view.js'
import ReceiveView from './dialogs/receive.view.js'
import PurchasesView from './purchases.view.js'

export const examples: Examples = {
	'./purchases.view.tsx': example(PurchasesView, {
		purchases: {
			data: [
				{ id: '1', name: '모니터 추가 구매', reference: 'PO-0001', vendor: '예시 상사', ordered: '2026. 12. 1.', total: '900,000원', state: { word: '주문', tone: 'info' } },
				{ id: '2', name: '건전지', reference: '', vendor: '', ordered: '2026. 11. 1.', total: '15,000원', state: { word: '입고 완료', tone: 'success' } },
			],
		},
		order: 'newest',
		onOrder: nothing,
		onAdd: nothing,
	}),
	'./dialogs/new-purchase.view.tsx': example(NewPurchaseView, {
		...dialog,
		vendors: [{ value: '1', label: '예시 상사' }],
		models: [{ value: '1', label: 'LG 27UP850' }],
		unit: '원',
		step: 1,
		total: () => '0원',
	}),
	'./dialogs/purchase.view.tsx': example(PurchaseView, {
		name: '모니터 추가 구매',
		state: { word: '주문', tone: 'info' },
		facts: [
			{ label: '업체', value: '예시 상사' },
			{ label: '주문 번호', value: 'PO-0001' },
			{ label: '주문일', value: '2026. 12. 1.' },
			{ label: '입고일', value: '-' },
			{ label: '합계', value: '900,000원' },
		],
		lines: { data: [{ id: '1', what: 'LG 27UP850', quantity: '2', cost: '450,000원', as: '자산', received: '0' }] },
		onReceive: nothing,
		onClose: nothing,
	}),
	'./dialogs/receive.view.tsx': example(ReceiveView, { ...dialog, spaces: [{ value: '1', label: '본사 › 4층 › 창고' }] }),
}
