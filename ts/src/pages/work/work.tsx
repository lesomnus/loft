import { useState, type ReactNode } from 'react'

import type { WorkOrder } from '../../../gen/loft/work_pb.js'
import { PermissionService, WorkOrderService, amountIn, amountStep, amountText, dateOf, fmt, fromInput, idStr, localInput, money, ref, ts, unitOf } from '../../api.js'
import { useAssets } from '../../app/choices.js'
import { useAddress, usePages } from '../../app/hooks.js'
import { loaded, mark, optionsOf } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useAct, useRpc } from '../../rpc.js'
import { conditionWord, workKindWord, workStatusWord } from '../../words.js'
import EditView from './dialogs/edit.view.js'
import FinishView from './dialogs/finish.view.js'
import OrderView from './dialogs/order.view.js'
import { NewWorkOrder } from './new-work-order.js'
import WorkView from './work.view.js'

/** The statuses there is still something to do in. */
const going = ['open', 'scheduled', 'in_progress']

export function Work(): ReactNode {
	const c = useCatalog()
	const at = useAddress()
	// What is still to be done, unless the address says otherwise.
	const status = at.get('status') || 'active'
	const [adding, setAdding] = useState(false)
	const [open, setOpen] = useState<WorkOrder>()
	const list = useRpc(WorkOrderService.method.list, { filters: status === 'active' || status === 'all' ? [] : [{ status }], size: 500 })

	const found = (list.data?.items ?? [])
		.filter((w) => status !== 'active' || going.includes(w.status))
		.sort((a, b) => (dateOf(a.dateStart ?? a.dateCreated)?.getTime() ?? 0) - (dateOf(b.dateStart ?? b.dateCreated)?.getTime() ?? 0))
	const { rows, ...pages } = usePages(found)
	const assets = useAssets([...rows.map((w) => w.asset?.id), open?.asset?.id])
	const assetOf = (w: WorkOrder) => {
		const a = assets.get(idStr(w.asset?.id))
		return a === undefined ? undefined : { id: idStr(a.id), tag: a.tag, name: a.name }
	}

	return (
		<>
			<WorkView
				orders={loaded(list, () =>
					rows.map((w) => ({
						id: idStr(w.id),
						kind: workKindWord[w.kind] ?? w.kind,
						name: w.name,
						notes: [...(w.everyDays > 0 ? [`${w.everyDays}일마다`] : []), ...(w.blocking ? ['예약 막음'] : [])],
						asset: assetOf(w),
						when: w.dateStart !== undefined ? fmt(w.dateStart) : `접수 ${fmt(w.dateCreated, 'date')}`,
						planned: w.dateStart !== undefined,
						cost: w.cost > 0n ? money(w.cost, w.currency) : undefined,
						state: mark(workStatusWord, w.status),
					})),
				)}
				busy={list.state === 'pending'}
				status={status}
				statuses={[{ value: 'active', label: '진행 중인 것' }, ...optionsOf(workStatusWord), { value: 'all', label: '전체' }]}
				onStatus={(v) => at.set({ status: v === 'active' ? '' : v })}
				{...pages}
				onOpen={(id) => setOpen(found.find((w) => idStr(w.id) === id))}
				addLabel={c.may(PermissionService.method.runWork) ? '작업 등록' : '고장 신고'}
				onAdd={() => setAdding(true)}
			/>
			{adding && <NewWorkOrder onClose={() => setAdding(false)} />}
			{open !== undefined && <Order key={idStr(open.id)} w={open} asset={assetOf(open)} onClose={() => setOpen(undefined)} />}
		</>
	)
}

/** One order, read, and what is done with it from there: a dialog in the place of the one before. */
function Order(props: { w: WorkOrder; asset?: { id: string; tag: string; name: string }; onClose: () => void }): ReactNode {
	const { w, onClose } = props
	const c = useCatalog()
	const act = useAct()
	const [mode, setMode] = useState<'view' | 'edit' | 'done' | 'cancel'>('view')
	const cost = amountText(w.cost, w.currency)

	if (mode === 'view') {
		const may = going.includes(w.status) && c.may(WorkOrderService.method.update)
		return (
			<OrderView
				name={w.name}
				state={mark(workStatusWord, w.status)}
				asset={props.asset}
				facts={[
					{ label: '구분', value: workKindWord[w.kind] ?? w.kind },
					{ label: '일정', value: w.dateStart !== undefined ? `${fmt(w.dateStart)}${w.dateEnd !== undefined ? ` – ${fmt(w.dateEnd)}` : ''}` : '-' },
					{ label: '예약 막음', value: w.blocking ? '예' : '아니오' },
					{ label: '반복', value: w.everyDays > 0 ? `${w.everyDays}일마다` : '-' },
					{ label: '업체', value: c.called(w.vendor?.id) || '-' },
					{ label: '비용', value: w.cost > 0n ? money(w.cost, w.currency) : '-' },
					{ label: '완료', value: fmt(w.dateCompleted) },
					{ label: '접수', value: fmt(w.dateCreated) },
				]}
				desc={w.desc}
				onClose={onClose}
				onCancel={may ? () => setMode('cancel') : undefined}
				onEdit={may ? () => setMode('edit') : undefined}
				onDone={may ? () => setMode('done') : undefined}
			/>
		)
	}
	if (mode === 'edit') {
		return (
			<EditView
				order={{ name: w.name, desc: w.desc, status: w.status, begins: localInput(dateOf(w.dateStart)), ends: localInput(dateOf(w.dateEnd)), blocking: w.blocking, cost }}
				statuses={going.map((value) => ({ value, label: workStatusWord[value] ?? value }))}
				unit={unitOf(w.currency)}
				step={amountStep(w.currency)}
				onClose={onClose}
				onSubmit={async (v) =>
					(await act(
						WorkOrderService.method.update,
						{
							ref: ref(w.id),
							name: v.name,
							desc: v.desc,
							status: v.status === w.status ? '' : v.status,
							dateStart: v.begins === '' ? undefined : ts(fromInput(v.begins)),
							dateEnd: v.ends === '' ? undefined : ts(fromInput(v.ends)),
							blocking: v.blocking,
							cost: amountIn(v.cost, w.currency) ?? 0n,
						},
						{ ok: '수정했습니다.' },
					)) !== undefined
				}
			/>
		)
	}
	return (
		<FinishView
			how={mode}
			cost={cost}
			unit={unitOf(w.currency)}
			step={amountStep(w.currency)}
			conditions={optionsOf(conditionWord)}
			onClose={onClose}
			onSubmit={async (v) =>
				(await act(
					mode === 'done' ? WorkOrderService.method.complete : WorkOrderService.method.cancel,
					{ ref: ref(w.id), reason: v.reason, cost: amountIn(v.cost, w.currency) ?? 0n, condition: v.condition },
					{ ok: mode === 'done' ? '완료했습니다.' : '취소했습니다.' },
				)) !== undefined
			}
		/>
	)
}
