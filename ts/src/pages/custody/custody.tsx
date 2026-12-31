import { Alert, DetailPage, Skeleton } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'

import type { Custody, CustodyLine } from '../../../gen/loft/custody_pb.js'
import { CustodyLineService, CustodyService, PermissionService, errorText, fmt, fromInput, idBytes, idStr, op, ref, sameId, ts } from '../../api.js'
import { useAssets, useSpaceOptions } from '../../app/choices.js'
import { loaded, optionsOf } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useAct, useRpc } from '../../rpc.js'
import { conditionWord, custodyKindWord } from '../../words.js'
import CustodyView from './custody.view.js'
import ExtendView from './dialogs/extend.view.js'
import ReturnView from './dialogs/return.view.js'
import { stateOf } from './state.js'
import { useStockNames } from './stocks.js'

export function CustodyPage(): ReactNode {
	const { id = '' } = useParams()
	const x = useRpc(CustodyService.method.get, { ref: ref(idBytes(id)) })
	if (x.data !== undefined) return <CustodyShown x={x.data} />
	return (
		<DetailPage aria-busy={x.state !== 'error'}>
			{x.state === 'error' ? <Alert tone="danger">{errorText(x.error)}</Alert> : <Skeleton variant="rect" height={320} />}
		</DetailPage>
	)
}

function CustodyShown(props: { x: Custody }): ReactNode {
	const x = props.x
	const c = useCatalog()
	const act = useAct()
	const lines = useRpc(CustodyLineService.method.list, { filters: [{ custody: ref(x.id) }], size: 500 })
	const [dialog, setDialog] = useState<'return' | 'extend'>()
	const close = () => setDialog(undefined)
	const mine = sameId(c.me.party?.id, x.party?.id)
	const open = x.status === 'open'

	const assets = useAssets((lines.data?.items ?? []).map((l) => l.asset?.id))
	const stocks = useStockNames((lines.data?.items ?? []).map((l) => l.stock?.id))
	const spaces = useSpaceOptions()
	const named = (l: CustodyLine): string => {
		if (l.asset === undefined) return stocks.get(idStr(l.stock?.id)) ?? '재고'
		const a = assets.get(idStr(l.asset.id))
		return a === undefined ? '…' : `${a.tag} ${a.name}`
	}

	return (
		<>
			<CustodyView
				kind={custodyKindWord[x.kind] ?? x.kind}
				who={c.called(x.party?.id)}
				state={stateOf(x)}
				facts={[
					{ label: '받은 사람', value: c.called(x.party?.id) || '-' },
					{ label: '건넨 날', value: fmt(x.dateIssued) },
					{ label: '반납 기한', value: x.dateDue !== undefined ? fmt(x.dateDue) : '없음 (지급)' },
					{ label: '인수 확인', value: x.dateAcknowledged !== undefined ? fmt(x.dateAcknowledged) : '대기' },
					{ label: '반납', value: x.dateReturned !== undefined ? fmt(x.dateReturned) : '-' },
					{ label: '메모', value: x.desc || '-' },
				]}
				lines={loaded(lines, (d) =>
					d.items.map((l) => {
						const left = l.quantity - l.returnedQuantity
						return {
							id: idStr(l.id),
							name: l.asset === undefined ? `${named(l)} × ${l.quantity}` : named(l),
							href: l.asset === undefined ? undefined : `/assets/${idStr(l.asset.id)}`,
							condition: l.conditionOut === '' ? undefined : `건넬 때 ${conditionWord[l.conditionOut] ?? l.conditionOut}`,
							state:
								left > 0n
									? { word: l.asset === undefined ? `${left} 남음` : '사용 중', tone: 'warning' as const }
									: { word: `반납 ${fmt(l.dateReturned, 'date')}`, tone: 'success' as const },
						}
					}),
				)}
				mine={mine}
				onAcknowledge={
					open && x.dateAcknowledged === undefined && (mine || c.may(PermissionService.method.acknowledgeForOthers))
						? () => void act(CustodyService.method.acknowledge, { ref: ref(x.id) }, { ok: '인수를 확인했습니다.' })
						: undefined
				}
				onExtend={open && c.may(CustodyService.method.extend) ? () => setDialog('extend') : undefined}
				onReturn={open && c.may(CustodyService.method.return) ? () => setDialog('return') : undefined}
			/>
			{dialog === 'return' && lines.data !== undefined && <Return x={x} lines={lines.data.items} named={named} spaces={spaces} onClose={close} />}
			{dialog === 'extend' && (
				<ExtendView
					onClose={close}
					onSubmit={async (due) => (await act(CustodyService.method.extend, { ref: ref(x.id), dateDue: ts(fromInput(due)) }, { ok: '연장했습니다.' })) !== undefined}
				/>
			)}
		</>
	)
}

function Return(props: { x: Custody; lines: CustodyLine[]; named: (l: CustodyLine) => string; spaces: { value: string; label: string }[]; onClose: () => void }): ReactNode {
	const act = useAct()
	// One for as long as the dialog is there, so that a retry gives back once.
	const [key] = useState(op)
	return (
		<ReturnView
			lines={props.lines
				.filter((l) => l.quantity > l.returnedQuantity)
				.map((l) => ({ id: idStr(l.id), name: props.named(l), left: Number(l.quantity - l.returnedQuantity), counted: l.asset === undefined }))}
			conditions={optionsOf(conditionWord)}
			spaces={props.spaces}
			onClose={props.onClose}
			onSubmit={async (v) =>
				(await act(
					CustodyService.method.return,
					{
						ref: ref(props.x.id),
						lines: v.lines.map((l) => ({ line: ref(idBytes(l.id)), quantity: BigInt(l.quantity || '0'), condition: l.condition })),
						to: v.to === '' ? undefined : ref(idBytes(v.to)),
						dateOccurred: v.at === '' ? undefined : ts(fromInput(v.at)),
						op: key,
					},
					{ ok: '반납 처리했습니다.' },
				)) !== undefined
			}
		/>
	)
}
