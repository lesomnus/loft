/**
 * What the tables of the reports do the same way with their numbers.
 *
 * @module
 */

import { Text, type ResourceColumn } from '@lesomnus/nox'

/**
 * A column of numbers, its name over their last digits.
 *
 * NOX-GAP(ResourceColumn align): a column says nothing of its side, so its
 * header is an element, and `label` is its name on a phone.
 */
export function figures(key: string, name: string, width: number, narrow?: ResourceColumn['narrow']): ResourceColumn {
	return {
		key,
		header: (
			<Text as="div" align="end">
				{name}
			</Text>
		),
		label: name,
		width,
		narrow,
	}
}
