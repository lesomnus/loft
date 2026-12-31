import { assetSearch, example, nothing, type Examples } from '../../app/example.js'
import LabelView from './label.view.js'
import ScanView from './scan.view.js'

export const examples: Examples = {
	'./scan.view.tsx': example(ScanView, { error: '아무것도 찾지 못했습니다.', onFind: nothing }),
	'./label.view.tsx': example(LabelView, { search: assetSearch, onAgain: nothing, onBind: async () => {} }),
}
