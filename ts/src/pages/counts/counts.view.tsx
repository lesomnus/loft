/**
 * The counts of what is really where: each opens on its own page.
 *
 * @module
 */

import { Badge, Button, DetailPage, List, ListItem, PageHeader, Pagination, Section, SegmentedControl, Stack } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded, Mark } from '../../app/view.js'

export type CountRow = {
	id: string
	name: string
	/** The space it is of. */
	where: string
	started: string
	/** Any member scans in it. */
	selfService: boolean
	state: Mark
}

export type CountsViewProps = {
	counts: Loaded<CountRow[]>
	/** What is drawn is in the order before, until this one's is here. */
	busy?: boolean
	order: 'newest' | 'oldest'
	onOrder: (v: 'newest' | 'oldest') => void
	page: number
	pages: number
	onPage: (page: number) => void
	/** Not there for somebody who starts none. */
	onAdd?: () => void
}

export default function CountsView(props: CountsViewProps): ReactNode {
	const { counts } = props
	return (
		<DetailPage scrollbarLabel="실사 스크롤" aria-busy={props.busy}>
			<Stack gap="md" paddingTop="md">
				<PageHeader
					title="실사"
					description="공간을 정해 실제로 있는 것을 스캔하고, 있어야 할 것과 맞춰 봅니다. 자가 실사는 누구나 스캔할 수 있습니다."
					actions={
						<>
							<SegmentedControl
								label="순서"
								value={props.order}
								options={[
									{ value: 'newest', label: '최신순' },
									{ value: 'oldest', label: '오래된순' },
								]}
								onChange={(v) => props.onOrder(v === 'oldest' ? 'oldest' : 'newest')}
							/>
							{props.onAdd !== undefined && (
								<Button variant="solid" onClick={props.onAdd}>
									+ 실사 시작
								</Button>
							)}
						</>
					}
				/>
				<Section aria-label="실사 목록">
					<List dividers aria-label="실사" query={counts} empty="진행한 실사가 없습니다.">
						{counts.data?.map((x) => (
							<ListItem
								key={x.id}
								href={`/counts/${x.id}`}
								truncate={false}
								title={x.name}
								description={[x.where, x.started].filter((v) => v !== '').join(' · ')}
								trailing={
									<>
										{x.selfService && <Badge>자가 실사</Badge>}
										<Badge tone={x.state.tone}>{x.state.word}</Badge>
									</>
								}
							/>
						))}
					</List>
				</Section>
				<Pagination zeroBased page={props.page} pages={props.pages} onPageChange={props.onPage} />
			</Stack>
		</DetailPage>
	)
}
