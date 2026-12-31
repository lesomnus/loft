/**
 * The counts of what is really where: each opens on its own page.
 *
 * @module
 */

import { Badge, Button, DetailPage, PageHeader, Pagination, ResourceLink, ResourceTable, Stack, TableCell, TableRow } from '@lesomnus/nox'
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
						props.onAdd !== undefined && (
							<Button variant="solid" onClick={props.onAdd}>
								+ 실사 시작
							</Button>
						)
					}
				/>
				<ResourceTable
					label="실사"
					query={counts}
					empty="진행한 실사가 없습니다."
					collapseAt={760}
					fillHeight={false}
					// Either way is the server's reading, from its newest or from its oldest.
					sort={{ key: 'started', direction: props.order === 'newest' ? 'descending' : 'ascending' }}
					onSortChange={(v) => props.onOrder(v.direction === 'ascending' ? 'oldest' : 'newest')}
					columns={[
						{ key: 'name', header: '실사', width: 220, grow: true, narrow: 'primary' },
						{ key: 'where', header: '범위', width: 180, grow: true },
						{ key: 'started', header: '시작', width: 120, sortable: true, sortDescendingFirst: true },
						{ key: 'state', header: '상태', width: 170, narrow: 'primary' },
					]}
				>
					{counts.data?.map((x) => (
						<TableRow key={x.id}>
							<TableCell>
								<ResourceLink plain href={`/counts/${x.id}`}>
									{x.name}
								</ResourceLink>
							</TableCell>
							<TableCell>{x.where}</TableCell>
							<TableCell>{x.started}</TableCell>
							<TableCell>
								<Stack direction="row" gap="xs" wrap>
									{x.selfService && <Badge>자가 실사</Badge>}
									<Badge tone={x.state.tone}>{x.state.word}</Badge>
								</Stack>
							</TableCell>
						</TableRow>
					))}
				</ResourceTable>
				<Pagination zeroBased page={props.page} pages={props.pages} onPageChange={props.onPage} />
			</Stack>
		</DetailPage>
	)
}
