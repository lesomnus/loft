import { example, nothing, saved, type Examples } from '../app/example.js'
import ConfirmView from './confirm.view.js'
import ReasonDialogView from './reason-dialog.view.js'

export const examples: Examples = {
	'./confirm.view.tsx': example(ConfirmView, { action: '실사 종료', question: '종료하면 더 스캔할 수 없습니다.', onYes: saved, onClose: nothing }),
	'./reason-dialog.view.tsx': example(ReasonDialogView, { title: '자산 대장 내보내기', onReason: saved, onClose: nothing }),
}
