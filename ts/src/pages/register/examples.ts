import { example, nothing, type Examples } from '../../app/example.js'
import RegisterView from './register.view.js'

export const examples: Examples = {
	'./register.view.tsx': example(RegisterView, {
		may: true,
		onForm: nothing,
		onFile: nothing,
		reading: false,
		preview: {
			file: '입고.csv',
			made: ['유형 삼각대'],
			issues: ['3행 태그: 태그 CM-001은 이미 있는 자산의 것입니다'],
			rows: [
				{ line: '2', tag: 'TR-001', name: '촬영용 삼각대', kind: '물품', type: '삼각대', model: '', where: 'SP-012', bad: false },
				{ line: '3', tag: 'CM-001', name: '공용 카메라', kind: '물품', type: '카메라', model: 'Canon EOS R6', where: '', bad: true },
			],
		},
		reason: '3월 입고',
		onReason: nothing,
		saving: false,
		onRegister: nothing,
		columns: [
			{ name: '이름', takes: '필수' },
			{ name: '취득일', takes: '2024-03-01처럼' },
			{ name: '상태', takes: '사용중, 주문, 수리중, 분실, 불용, 폐기. 비우면 사용중' },
		],
	}),
}
