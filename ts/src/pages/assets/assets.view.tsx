/**
 * The register: every asset, narrowed by a search and by what it is, where it
 * is and how it is; its rows are a list on a phone.
 *
 * @module
 */

import {
	ActionMenu,
	Alert,
	Badge,
	Button,
	ButtonAnchor,
	Checkbox,
	DetailPage,
	EmptyState,
	FilterBar,
	FormField,
	ListPage,
	PageHeader,
	Pagination,
	ResourceLink,
	ResourceTable,
	Stack,
	TableCell,
	TableRow,
	Text,
	ValueMenu,
} from '@lesomnus/nox'
import { useId, type ReactNode } from 'react'

import { phoneRows, useNarrow } from '../../app/hooks.js'
import type { Loaded, Mark, Option } from '../../app/view.js'

export type AssetRow = {
	id: string
	tag: string
	name: string
	/** 공간, 키트 or 그룹; nothing for an ordinary thing. */
	kind?: string
	/** Its type and its model. */
	what: string
	states: Mark[]
	where: string
	who: string
}

export type AssetFilters = { kind: string; status: string; type: string; within: string }

export type AssetsViewProps = {
	assets: Loaded<{ rows: AssetRow[]; total: number }>
	/** What is drawn is of the search before, until this one's is here. */
	busy?: boolean
	search: string
	onSearch: (v: string) => void
	/** Why what is typed is not searched for yet. */
	searchRule?: string
	filters: AssetFilters
	onFilter: (key: keyof AssetFilters, value: string) => void
	/** What each filter offers. */
	options: Record<keyof AssetFilters, Option[]>
	picked: string[]
	onPick: (ids: string[]) => void
	page: number
	pages: number
	onPage: (page: number) => void
	/** Each not there for somebody who may not. */
	onExport?: () => void
	onAdd?: () => void
	/** Goes to 대량 등록, from the menu that a phone has in the place of the link. */
	onSheet?: () => void
}

// Four in a row at 1280: a field's own padding is not counted by the bar otherwise.
const fits = { boxSizing: 'border-box' } as const

export default function AssetsView(props: AssetsViewProps): ReactNode {
	const narrow = useNarrow()
	const rule = useId()
	const { picked, onPick, filters, options, assets } = props
	const rows = assets.data?.rows ?? []
	const page = rows.map((a) => a.id)
	const all = page.length > 0 && page.every((id) => picked.includes(id))
	const some = page.some((id) => picked.includes(id))
	// What a phone's header has no room for.
	const more = [
		...(props.onExport === undefined ? [] : [{ label: 'CSV로 내보내기', run: props.onExport }]),
		...(props.onSheet === undefined ? [] : [{ label: '대량 등록', run: props.onSheet }]),
	]
	const toggle = (id: string) => onPick(picked.includes(id) ? picked.filter((v) => v !== id) : [...picked, id])

	const head = (
		<Stack gap="md">
			<PageHeader
				title="자산"
				description={assets.data === undefined ? '…' : `${assets.data.total}개`}
				actions={
					<>
						{picked.length > 0 && <ButtonAnchor href={`/labels/print?assets=${picked.join(',')}`}>라벨 인쇄 ({picked.length})</ButtonAnchor>}
						{!narrow && props.onExport !== undefined && <Button onClick={props.onExport}>CSV로 내보내기</Button>}
						{!narrow && props.onSheet !== undefined && <ButtonAnchor href="/assets/register">대량 등록</ButtonAnchor>}
						{props.onAdd !== undefined && (
							<Button variant="solid" onClick={props.onAdd}>
								+ 자산 등록
							</Button>
						)}
						{narrow && more.length > 0 && <ActionMenu label="자산 더 보기" items={more} />}
					</>
				}
			/>
			<FilterBar
				role="search"
				aria-label="자산 거르기"
				label="필터"
				collapseAt={760}
				active={Object.values(filters).filter((v) => v !== '').length}
				search={
					<FormField label="검색">
						<input
							type="search"
							placeholder="이름, 태그, 시리얼, 모델, 사용자"
							value={props.search}
							onChange={(e) => props.onSearch(e.target.value)}
							aria-describedby={props.searchRule === undefined ? undefined : rule}
						/>
					</FormField>
				}
			>
				<FormField label="종류" style={fits}>
					<ValueMenu label="종류" value={filters.kind} options={options.kind} choose={(v) => props.onFilter('kind', v)} alignItemWithTrigger />
				</FormField>
				<FormField label="상태" style={fits}>
					<ValueMenu label="상태" value={filters.status} options={options.status} choose={(v) => props.onFilter('status', v)} alignItemWithTrigger />
				</FormField>
				<FormField label="유형" style={fits}>
					<ValueMenu label="유형" value={filters.type} options={options.type} choose={(v) => props.onFilter('type', v)} searchable />
				</FormField>
				<FormField label="위치" style={fits}>
					<ValueMenu label="위치" value={filters.within} options={options.within} choose={(v) => props.onFilter('within', v)} searchable />
				</FormField>
			</FilterBar>
			{props.searchRule !== undefined && (
				<Alert tone="warning" role="note" id={rule}>
					{props.searchRule} 지금은 검색어 없이 보여 줍니다.
				</Alert>
			)}
		</Stack>
	)
	const table = (
		<ResourceTable
			label="자산"
			query={assets}
			empty={<EmptyState size="compact" titleAs="p" title="조건에 맞는 자산이 없습니다." role="status" />}
			collapseAt={760}
			fillHeight={!narrow}
			style={narrow ? phoneRows : undefined}
			columns={[
				{
					key: 'pick',
					header: (
						<Checkbox
							aria-label="이 쪽 모두 고르기"
							checked={all}
							indeterminate={some && !all}
							onChange={() => onPick(all ? picked.filter((v) => !page.includes(v)) : [...new Set([...picked, ...page])])}
						/>
					),
					width: 40,
					narrow: 'primary',
				},
				{ key: 'tag', header: '태그', width: 100 },
				{ key: 'name', header: '이름', width: 220, grow: true, narrow: 'primary' },
				{ key: 'what', header: '유형 / 모델', width: 170, grow: true, narrow: 'hidden' },
				{ key: 'state', header: '상태', width: narrow ? 60 : 120, narrow: 'primary' },
				{ key: 'where', header: '위치', width: 170, grow: true },
				{ key: 'who', header: '사용자', width: 110 },
			]}
		>
			{rows.map((a) => (
				<TableRow key={a.id} selected={picked.includes(a.id)}>
					<TableCell>
						<Checkbox aria-label={`${a.tag} 고르기`} checked={picked.includes(a.id)} onChange={() => toggle(a.id)} />
					</TableCell>
					<TableCell>
						<Text variant="mono" wrap="nowrap">
							{a.tag}
						</Text>
					</TableCell>
					<TableCell>
						<ResourceLink plain href={`/assets/${a.id}`}>
							{a.name}
						</ResourceLink>
					</TableCell>
					<TableCell>
						<Text color="muted" lines={2}>
							{a.what}
						</Text>
					</TableCell>
					<TableCell>
						<Stack direction="row" gap="xs" wrap>
							{a.states.map((s) => (
								<Badge key={s.word} tone={s.tone}>
									{s.word}
								</Badge>
							))}
						</Stack>
					</TableCell>
					<TableCell>
						<Text lines={2}>{a.where}</Text>
					</TableCell>
					<TableCell>{a.who}</TableCell>
				</TableRow>
			))}
		</ResourceTable>
	)
	const pager = <Pagination zeroBased page={props.page} pages={props.pages} onPageChange={props.onPage} />

	if (narrow) {
		return (
			<DetailPage scrollbarLabel="자산 스크롤" aria-busy={props.busy}>
				<Stack gap="md" paddingTop="md">
					{head}
					{table}
					{pager}
				</Stack>
			</DetailPage>
		)
	}
	return (
		<ListPage aria-busy={props.busy}>
			<Stack paddingY="md">{head}</Stack>
			{table}
			{pager}
		</ListPage>
	)
}
