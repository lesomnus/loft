import { example, nothing, type Examples } from '../../app/example.js'
import LabelsView from './labels.view.js'

/** Nobody's: a square where a QR would be. */
const qr = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h3v3H0zM5 0h3v3H5zM0 5h3v3H0zM4 4h1v1H4zM6 5h2v1H6zM5 7h1v1H5z"/></svg>')}`

export const examples: Examples = {
	'./labels.view.tsx': example(LabelsView, {
		labels: {
			data: [
				{ id: '1', qr, tag: 'NB-001', name: '업무용 노트북', code: '7K2M-Q9XD 예시 회사' },
				{ id: '2', qr, tag: '', name: '미부착 라벨', code: '3F8T-1WZC 예시 회사' },
			],
		},
		host: 'loft.example.com',
		size: 'm',
		onSize: nothing,
		onPrint: nothing,
	}),
}
