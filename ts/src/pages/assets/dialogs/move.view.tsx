import { Button, DateTimeField, Dialog, DialogBody, DialogFooter, DialogHeader, DialogTitle, FormField, Grid, NumberField, SearchChoice, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm } from '../../../app/hooks.js'
import type { AssetSearch, Option } from '../../../app/view.js'

export type Move = {
	/** Into a space, into another asset, or out of whatever it is in. */
	where: 'space' | 'asset' | 'out'
	space: string
	asset: string
	how: string
	slot: string
	uFrom: string
	uTo: string
	at: string
	reason: string
}

export type MoveViewProps = {
	tag: string
	spaces: Option[]
	/** How a thing is in what holds it: 놓임, 장착, 구성품. */
	hows: Option[]
	search: AssetSearch
	onSubmit: (v: Move) => Promise<boolean>
	onClose: () => void
}

export default function MoveView(props: MoveViewProps): ReactNode {
	const [v, setV] = useState<Move>({ where: 'space', space: '', asset: '', how: 'located', slot: '', uFrom: '', uTo: '', at: '', reason: '' })
	const set = (x: Partial<Move>) => setV((was) => ({ ...was, ...x }))
	const form = useDialogForm({ onSubmit: () => props.onSubmit(v), onClose: props.onClose })

	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>{props.tag} 이동</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						<FormField label="어디로">
							<select value={v.where} onChange={(e) => set({ where: e.target.value as Move['where'] })}>
								<option value="space">공간으로</option>
								<option value="asset">다른 자산 안으로 (랙, 키트, 장비)</option>
								<option value="out">어디에도 없음 (꺼냄)</option>
							</select>
						</FormField>
						{v.where === 'space' && (
							<FormField label="공간" required>
								<select value={v.space} onChange={(e) => set({ space: e.target.value })} required>
									<option value="">공간 선택</option>
									{props.spaces.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))}
								</select>
							</FormField>
						)}
						{v.where === 'asset' && <SearchChoice label="자산" placeholder="자산을 찾으세요" value={v.asset} onChange={(asset) => set({ asset })} required {...props.search} />}
						{v.where !== 'out' && (
							<Grid columns={2} gap="md" below={{ width: 380, columns: 1 }}>
								<FormField label="배치">
									<select value={v.how} onChange={(e) => set({ how: e.target.value })}>
										{props.hows.map((o) => (
											<option key={o.value} value={o.value}>
												{o.label}
											</option>
										))}
									</select>
								</FormField>
								<FormField label="자리" hint="선반, 슬롯, 좌석 번호 등">
									<input value={v.slot} onChange={(e) => set({ slot: e.target.value })} />
								</FormField>
								{v.how === 'installed' && (
									<NumberField label="랙 U 시작" min={1} value={v.uFrom} onValueChange={(value) => set({ uFrom: value })} />
								)}
								{v.how === 'installed' && (
									<NumberField label="랙 U 끝" min={1} value={v.uTo} onValueChange={(value) => set({ uTo: value })} />
								)}
							</Grid>
						)}
						<DateTimeField label="언제" hint="비우면 지금. 지난 일을 늦게 기록할 때 그 시점을 적습니다" value={v.at} onValueChange={(value) => set({ at: value })} />
						<FormField label="사유">
							<input value={v.reason} onChange={(e) => set({ reason: e.target.value })} />
						</FormField>
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy} disabled={v.where === 'asset' && v.asset === ''}>
						이동
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
