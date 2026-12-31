/**
 * The fields a type of asset declares (`AssetType.spec.attributes`): which
 * there are, and of what kind, is a workspace's own to say, so no page can
 * have them written out. Loft's own thing, and in both forms an asset is
 * written in.
 *
 * @module
 */

import { DateField, FormField, NumberField } from '@lesomnus/nox'
import type { ReactNode } from 'react'

export type Attribute = { key: string; label: string; unit: string; type: string; options: string[]; required: boolean }

export function AttributeFields(props: { attributes: Attribute[]; value: Record<string, string>; onChange: (v: Record<string, string>) => void }): ReactNode {
	return props.attributes.map((d) => {
		const v = props.value[d.key] ?? ''
		const set = (x: string) => props.onChange({ ...props.value, [d.key]: x })
		const options =
			d.type === 'enum'
				? d.options.map((o) => ({ value: o, label: o }))
				: d.type === 'bool'
					? [
							{ value: 'true', label: '예' },
							{ value: 'false', label: '아니오' },
						]
					: undefined
		const field = { label: `${d.label || d.key}${d.unit ? ` (${d.unit})` : ''}`, required: d.required }
		if (d.type === 'number') return <NumberField key={d.key} {...field} step="any" value={v} onValueChange={set} />
		if (d.type === 'date') return <DateField key={d.key} {...field} value={v} onValueChange={set} />
		return (
			<FormField key={d.key} {...field}>
				{options !== undefined ? (
					<select value={v} onChange={(e) => set(e.target.value)} required={d.required}>
						<option value="">-</option>
						{options.map((o) => (
							<option key={o.value} value={o.value}>
								{o.label}
							</option>
						))}
					</select>
				) : (
					<input value={v} onChange={(e) => set(e.target.value)} required={d.required} />
				)}
			</FormField>
		)
	})
}
