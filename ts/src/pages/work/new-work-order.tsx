/**
 * A new work order: also from an asset.
 *
 * Other areas import it from here and by these props, so both stay as they are.
 *
 * @module
 */

import type { ReactNode } from 'react'

import type { Asset } from '../../../gen/loft/asset_pb.js'
import { PermissionService, WorkOrderService, amountIn, amountStep, fromInput, idBytes, idStr, place, ref, ts, unitOf } from '../../api.js'
import { useAssetSearch, usePartyOptions } from '../../app/choices.js'
import { optionsOf } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useAct } from '../../rpc.js'
import { workKindWord } from '../../words.js'
import NewWorkOrderView from './dialogs/new-work-order.view.js'

export function NewWorkOrder(props: { asset?: Asset; onClose: () => void }): ReactNode {
	const c = useCatalog()
	const act = useAct()
	const search = useAssetSearch()
	const vendors = usePartyOptions(['vendor'])
	const a = props.asset
	// Deciding work rather than reporting it broken (D89).
	const decides = c.may(PermissionService.method.runWork)

	return (
		<NewWorkOrderView
			decides={decides}
			asset={idStr(a?.id)}
			// What it was opened on is named, whatever is searched for since.
			search={a === undefined ? search : { ...search, options: [{ value: idStr(a.id), label: `${a.tag} ${a.name}` }, ...search.options.filter((o) => o.value !== idStr(a.id))] }}
			kinds={optionsOf(workKindWord)}
			vendors={vendors}
			unit={unitOf()}
			step={amountStep()}
			onClose={props.onClose}
			onSubmit={async (v) =>
				(await act(
					WorkOrderService.method.add,
					{
						asset: ref(idBytes(v.asset)),
						kind: v.kind,
						name: v.name,
						desc: v.desc,
						dateStart: v.begins === '' ? undefined : ts(fromInput(v.begins)),
						dateEnd: v.ends === '' ? undefined : ts(fromInput(v.ends)),
						blocking: v.blocking,
						everyDays: Number(v.every || 0),
						vendor: v.vendor === '' ? undefined : ref(idBytes(v.vendor)),
						cost: amountIn(v.cost) ?? 0n,
						// What the cost was typed in, as the form said it.
						currency: place.currency,
					},
					{ ok: decides ? '등록했습니다.' : '신고했습니다. 담당자에게 전달됩니다.' },
				)) !== undefined
			}
		/>
	)
}
