import {
	Alert,
	Button,
	ButtonAnchor,
	CheckboxField,
	DateTimeField,
	Dialog,
	DialogBody,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	FormField,
	Grid,
	GridItem,
	List,
	ListItem,
	NumberField,
	SearchChoice,
	Stack,
	Text,
} from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useDialogForm, useNarrow } from '../../../app/hooks.js'
import type { AssetSearch, Option } from '../../../app/view.js'

export type NewCustody = {
	party: string
	/** `issue` for keeps, `loan` until it is due back. */
	kind: string
	/** Empty for an issue. */
	due: string
	stocks: { id: string; quantity: string }[]
	desc: string
}

export type NewCustodyViewProps = {
	/** Who it is for and when it is due back, where that is known: a loan then. */
	party: string
	due: string
	parties: Option[]
	/** What whoever hands it over is to know first. */
	note?: ReactNode
	/** What may be picked instead of what it began with, a box each. */
	choices: { label: string; hint?: string; options: Option[] }[]
	/** What is handed over: `held` is by somebody already. */
	assets: { id: string; name: string; held: boolean }[]
	onAssets: (ids: string[]) => void
	search: AssetSearch
	/** What is booked of it over the time it would be out. */
	booked: { id: string; text: string }[]
	/** When it would be back, or empty: what `booked` is asked for. */
	onUntil: (due: string) => void
	stocks: (Option & { name: string })[]
	onSubmit: (v: NewCustody) => Promise<boolean>
	onClose: () => void
}

export default function NewCustodyView(props: NewCustodyViewProps): ReactNode {
	const { assets, onAssets } = props
	const ids = assets.map((a) => a.id)
	const [party, setParty] = useState(props.party)
	const [kind, setKind] = useState(props.due === '' ? 'issue' : 'loan')
	const [due, setDue] = useState(props.due)
	const narrow = useNarrow()
	const [stock, setStock] = useState('')
	const [quantity, setQuantity] = useState('1')
	const [stocks, setStocks] = useState<{ id: string; quantity: string; name: string }[]>([])
	const [desc, setDesc] = useState('')
	const form = useDialogForm({ onSubmit: () => props.onSubmit({ party, kind, due: kind === 'loan' ? due : '', stocks, desc }), onClose: props.onClose })
	const wide = { width: 380, columns: 1 }

	return (
		<Dialog {...form.dialog}>
			<form onSubmit={form.submit}>
				<DialogHeader>
					<DialogTitle>지급·대여</DialogTitle>
				</DialogHeader>
				<DialogBody>
					<Stack gap="md">
						{props.note}
						{props.choices.map((c) => (
							<Stack key={c.label} role="group" aria-label={c.label} gap="xs">
								<Text weight="medium">{c.label}</Text>
								{c.options.map((o) => (
									<CheckboxField
										key={o.value}
										label={o.label}
										checked={ids.includes(o.value)}
										onChange={(e) => onAssets(e.target.checked ? [...ids, o.value] : ids.filter((id) => id !== o.value))}
									/>
								))}
								{c.hint !== undefined && <Text variant="caption">{c.hint}</Text>}
							</Stack>
						))}
						<Grid columns={2} gap="md" below={wide}>
							<FormField label="받는 사람" required>
								<select value={party} onChange={(e) => setParty(e.target.value)} required>
									<option value="">선택</option>
									{props.parties.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))}
								</select>
							</FormField>
							<FormField label="구분">
								<select
									value={kind}
									onChange={(e) => {
										setKind(e.target.value)
										props.onUntil(e.target.value === 'loan' ? due : '')
									}}
								>
									<option value="issue">지급 (기한 없음)</option>
									<option value="loan">대여 (반납 기한)</option>
								</select>
							</FormField>
							{kind === 'loan' && (
								<GridItem span={2}>
									<DateTimeField label="반납 기한" required value={due}
											onValueChange={(value) => {
												setDue(value)
												props.onUntil(value)
											}} />
								</GridItem>
							)}
						</Grid>
						<SearchChoice
							label="자산 추가"
							placeholder="태그, 이름, 시리얼로 찾기"
							value=""
							onChange={(id) => {
								if (!ids.includes(id)) onAssets([...ids, id])
							}}
							{...props.search}
						/>
						{assets.length > 0 && (
							<List dividers size="compact" aria-label="건넬 자산">
								{assets.map((a) => (
									<ListItem
										key={a.id}
										truncate={false}
										title={a.name}
										description={a.held ? <Text color="danger">이미 누군가 가지고 있음</Text> : undefined}
										actions={
											<Button aria-label={`${a.name} 빼기`} onClick={() => onAssets(ids.filter((id) => id !== a.id))}>
												빼기
											</Button>
										}
									/>
								))}
							</List>
						)}
						{props.booked.length > 0 && (
							<Alert tone="warning" role="note" aria-label="겹치는 예약" title="겹치는 예약">
								<Stack gap="xs">
									<Stack as="ul">
										{props.booked.map((b) => (
											<Stack as="li" key={b.id}>
												{b.text}
											</Stack>
										))}
									</Stack>
									<Text as="p" variant="caption">
										건네도 그 예약은 시간을 그대로 잡고 나가 있는 자산으로 보이며, 예약한 사람과 관리자에게 알립니다. 돌아오기 전에는 그 예약의 수령 때 건넬 수 없습니다.
									</Text>
								</Stack>
							</Alert>
						)}
						<Grid columns={narrow ? ['1fr', 'auto'] : ['1fr', 88, 'auto']} gap="sm" align="end">
							{/* A name needs the whole of a phone's width; how many and the button are under it. */}
							<FormField label="재고에서" style={narrow ? { gridColumn: '1 / -1' } : undefined}>
								<select value={stock} onChange={(e) => setStock(e.target.value)}>
									<option value="">재고 선택</option>
									{props.stocks.map((o) => (
										<option key={o.value} value={o.value}>
											{o.label}
										</option>
									))}
								</select>
							</FormField>
							<NumberField label="수량" min={1} value={quantity} onValueChange={setQuantity} />
							<Button
								variant="outline"
								disabled={stock === '' || !(Number(quantity) >= 1)}
								onClick={() => {
									setStocks([...stocks, { id: stock, quantity, name: props.stocks.find((s) => s.value === stock)?.name ?? '' }])
									setStock('')
									setQuantity('1')
								}}
							>
								추가
							</Button>
						</Grid>
						{stocks.length > 0 && (
							<List dividers size="compact" aria-label="건넬 재고">
								{stocks.map((s, i) => (
									<ListItem
										key={i}
										truncate={false}
										title={`${s.name} × ${s.quantity}`}
										actions={
											<Button aria-label={`${s.name} 빼기`} onClick={() => setStocks(stocks.filter((_, j) => j !== i))}>
												빼기
											</Button>
										}
									/>
								))}
							</List>
						)}
						<FormField label="메모">
							<input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="예: 입사 지급, 출장용" />
						</FormField>
						<Text as="p" variant="caption">
							<ButtonAnchor size="compact" href="/scan">
								스캔
							</ButtonAnchor>
							으로도 자산을 찾을 수 있습니다.
						</Text>
					</Stack>
				</DialogBody>
				<DialogFooter>
					<Button onClick={form.close}>취소</Button>
					<Button type="submit" variant="solid" loading={form.busy} disabled={assets.length === 0 && stocks.length === 0}>
						건네기
					</Button>
				</DialogFooter>
			</form>
		</Dialog>
	)
}
