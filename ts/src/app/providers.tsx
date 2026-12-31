/**
 * What every page is drawn in, whoever is signed in: the theme, the words
 * Nox's components say, and the corner the page says what happened in.
 *
 * Nox Studio draws a view in the same (`studio/setup.tsx`), so what a designer
 * sees is what the app draws.
 *
 * @module
 */

import { ThemeProvider, ToastProvider, UIProvider, createLocalStorageThemeStorage, type UITranslate } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import '@lesomnus/nox/styles-core.css'
import './theme.css'

const storage = createLocalStorageThemeStorage('loft.theme')

/** What Nox's components say by themselves, in Korean; one not here is said as Nox says it. */
const words: Record<string, string> = {
	Search: '검색',
	'Search options': '검색 옵션',
	'Search results': '검색 결과',
	'Close search': '검색 닫기',
	'Search {label}': '{label} 검색',
	'Scroll {label}': '{label} 스크롤',
	'Scroll {label} choices': '{label} 선택지 스크롤',
	'{label} choices': '{label} 선택지',
	'Filter by {label}': '{label}(으)로 거르기',
	'No matches': '없습니다',
	'Recently selected': '최근에 고른 것',
	'Loading…': '불러오는 중…',
	'Could not load choices': '불러오지 못했습니다',
	Clear: '지우기',
	'Clear {label}': '{label} 지우기',
	Apply: '적용',
	Done: '완료',
	Cancel: '취소',
	Confirm: '확인',
	'Working…': '처리 중…',
	Retry: '다시 시도',
	Dismiss: '닫기',
	'Dismiss error': '오류 닫기',
	'Action failed': '하지 못했습니다',
	'Action failed. Please try again.': '하지 못했습니다. 다시 해 보세요.',
	Increase: '늘어남',
	Decrease: '줄어듦',
	More: '더 보기',
	Copy: '복사',
	Copied: '복사했습니다',
	'Copy failed': '복사하지 못했습니다',
	Today: '오늘',
	'Previous month': '이전 달',
	'Next month': '다음 달',
	'Choose a start date': '첫날을 고르세요',
	'Choose an end date': '마지막 날을 고르세요',
	'Choose date': '날짜 고르기',
	'Clear date': '날짜 지우기',
	'Calendar for {label}': '{label} 달력',
	'This selection is unavailable.': '고를 수 없는 날짜입니다.',
	Filters: '필터',
	'Load more': '더 보기',
	'Sort by': '정렬',
	Ascending: '오름차순',
	Descending: '내림차순',
	'More actions': '더 보기',
	'Show details': '자세히',
	'Hide details': '접기',
	'About {label}': '{label} 설명',
	'{count} selected': '{count}개 고름',
	'Edit {label}': '{label} 고치기',
	Notifications: '알림 메시지',
	Pages: '쪽',
	Previous: '이전',
	Next: '다음',
	'Page {page}': '{page}쪽',
	'Page {page} of {count}': '{count}쪽 가운데 {page}쪽',
	Breadcrumb: '위치',
	'Choose file': '파일 고르기',
	'Choose files': '파일 고르기',
	'No file chosen': '고른 파일이 없습니다',
	'or drop it here': '또는 여기에 끌어다 놓기',
	'or drop them here': '또는 여기에 끌어다 놓기',
	'This kind of file is not accepted.': '받지 않는 종류의 파일입니다.',
}

const translate: UITranslate = (message, values = {}) => (words[message] ?? message).replace(/\{(\w+)\}/g, (m, k: string) => String(values[k] ?? m))

export function Providers(props: { children: ReactNode }): ReactNode {
	return (
		<ThemeProvider defaultPreference="system" storage={storage}>
			<UIProvider locale="ko" translate={translate}>
				<ToastProvider>{props.children}</ToastProvider>
			</UIProvider>
		</ThemeProvider>
	)
}
