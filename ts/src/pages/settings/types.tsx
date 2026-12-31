import { useState, type ReactNode } from 'react'

import { AssetTypeService, idBytes, idStr, ref } from '../../api.js'
import { optionsOf } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useAct } from '../../rpc.js'
import { attrTypeWord, kindWord } from '../../words.js'
import TypeView, { type TypeDraft } from './dialogs/type.view.js'
import TypesView from './tabs/types.view.js'

/** What is written of the attributes, as the server takes it: one with no key is none. */
function attributesOf(v: TypeDraft) {
	return v.attributes
		.filter((a) => a.key.trim() !== '')
		.map((a) => ({
			key: a.key.trim(),
			label: a.label.trim(),
			type: a.type,
			required: a.required,
			unit: a.unit.trim(),
			options:
				a.type === 'enum'
					? a.options
							.split(',')
							.map((o) => o.trim())
							.filter((o) => o !== '')
					: [],
		}))
}

export function Types(): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const [open, setOpen] = useState<string>()
	const t = open === undefined || open === 'new' ? undefined : c.type(idBytes(open))
	return (
		<>
			<TypesView
				types={c.types
					.slice()
					.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, 'ko') : a.kind.localeCompare(b.kind)))
					.map((v) => ({
						id: idStr(v.id),
						name: v.name,
						kind: kindWord[v.kind] ?? v.kind,
						attributes: (v.spec?.attributes ?? []).map((a) => a.label || a.key).join(', '),
						version: `v${v.schemaVersion}`,
					}))}
				onAdd={c.may(AssetTypeService.method.add) ? () => setOpen('new') : undefined}
				onOpen={c.may(AssetTypeService.method.update) ? setOpen : undefined}
			/>
			{open !== undefined && (open === 'new' || t !== undefined) && (
				<TypeView
					key={open}
					was={
						t && {
							name: t.name,
							kind: t.kind,
							attributes: (t.spec?.attributes ?? []).map((a) => ({ key: a.key, label: a.label, type: a.type || 'text', unit: a.unit, options: a.options.join(', '), required: a.required })),
						}
					}
					kinds={optionsOf(kindWord)}
					forms={optionsOf(attrTypeWord)}
					onClose={() => setOpen(undefined)}
					onSubmit={async (v) => {
						const spec = { attributes: attributesOf(v), capabilities: t?.spec?.capabilities ?? [] }
						if (t === undefined) return (await act(AssetTypeService.method.add, { name: v.name, kind: v.kind, spec }, { ok: '추가했습니다.' })) !== undefined
						return (await act(AssetTypeService.method.update, { ref: ref(t.id), name: v.name, spec }, { ok: '바꿨습니다.' })) !== undefined
					}}
				/>
			)}
		</>
	)
}
