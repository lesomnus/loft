/**
 * What the page says happened, for a few seconds: Nox's toasts, by the three
 * things Loft says with them.
 *
 * @module
 */

import { useToast as useNoxToast } from '@lesomnus/nox'
import { useCallback } from 'react'

const toneOf = { ok: 'success', bad: 'danger', info: 'info' } as const

export function useToast(): (text: string, tone?: keyof typeof toneOf) => void {
	const toast = useNoxToast()
	return useCallback((text, tone = 'ok') => void toast(text, { tone: toneOf[tone] }), [toast])
}
