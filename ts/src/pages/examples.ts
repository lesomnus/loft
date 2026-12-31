import { example, type Examples } from '../app/example.js'
import NotFoundView from './not-found.view.js'

export const examples: Examples = {
	'./not-found.view.tsx': example(NotFoundView, { title: '잘못된 주소입니다.' }),
}
