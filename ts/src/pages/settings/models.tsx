import { useState, type ReactNode } from 'react'

import { ItemModelService, idBytes, idStr, ref } from '../../api.js'
import { useTypeOptions } from '../../app/choices.js'
import { modelName, useCatalog } from '../../catalog.js'
import { useAct } from '../../rpc.js'
import ModelView from './dialogs/model.view.js'
import ModelsView from './tabs/models.view.js'

export function Models(): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const types = useTypeOptions()
	const [open, setOpen] = useState<string>()
	const m = open === undefined || open === 'new' ? undefined : c.model(idBytes(open))
	return (
		<>
			<ModelsView
				models={c.models
					.map((v) => ({ id: idStr(v.id), name: modelName(v), code: v.code, type: c.type(v.type?.id)?.name ?? '' }))
					.sort((a, b) => a.name.localeCompare(b.name, 'ko'))}
				onAdd={c.may(ItemModelService.method.add) ? () => setOpen('new') : undefined}
				onOpen={c.may(ItemModelService.method.update) ? setOpen : undefined}
			/>
			{open !== undefined && (open === 'new' || m !== undefined) && (
				<ModelView
					key={open}
					title={m === undefined ? '모델 추가' : `${modelName(m)} 수정`}
					was={{ maker: m?.maker ?? '', name: m?.name ?? '', code: m?.code ?? '', type: idStr(m?.type?.id), rackUnits: String(m?.spec?.rackUnits ?? '') }}
					types={types}
					onClose={() => setOpen(undefined)}
					onSubmit={async (v) => {
						const spec = v.rackUnits === '' || v.rackUnits === '0' ? undefined : { rackUnits: Number(v.rackUnits), slots: m?.spec?.slots ?? [], heightUnits: 0 }
						const said = { name: v.name, maker: v.maker, code: v.code, type: v.type === '' ? undefined : ref(idBytes(v.type)), spec }
						if (m === undefined) return (await act(ItemModelService.method.add, said, { ok: '추가했습니다.' })) !== undefined
						return (await act(ItemModelService.method.update, { ref: ref(m.id), ...said, typeNull: v.type === '' }, { ok: '바꿨습니다.' })) !== undefined
					}}
				/>
			)}
		</>
	)
}
