import { Badge, DateTimeField, Pagination, ResourceLink, ResourceTable, SectionHeading, Stack, TableCell, TableRow } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { phoneRows, useNarrow, usePages } from '../../../app/hooks.js'
import type { Loaded, Mark } from '../../../app/view.js'

export type Change = { key: string; id: string; tag: string; name: string; what: Mark; field: string; before: string; after: string }

export type DiffViewProps = {
	/** The two moments, as fields write them. */
	from: string
	onFrom: (v: string) => void
	to: string
	onTo: (v: string) => void
	/** What is drawn is of the moments before, until these ones' is here. */
	busy?: boolean
	changes: Loaded<Change[]>
}

export default function DiffView(props: DiffViewProps): ReactNode {
	const { changes } = props
	const narrow = useNarrow()
	const { rows, ...pages } = usePages(changes.data ?? [])
	return (
		<Stack as="section" gap="sm" aria-busy={props.busy}>
			<SectionHeading title="두 시점 비교" />
			<Stack gap="md">
				<Stack direction="row" wrap gap="md">
					<DateTimeField label="이전 시점" width={260} value={props.from} onValueChange={props.onFrom} />
					<DateTimeField label="이후 시점" width={260} value={props.to} onValueChange={props.onTo} />
				</Stack>
				<ResourceTable
					label="바뀐 것"
					query={changes}
					empty="바뀐 것이 없습니다."
					collapseAt={760}
					fillHeight={false}
					style={narrow ? phoneRows : undefined}
					columns={[
						{ key: 'asset', header: '자산', width: 220, grow: true, narrow: 'primary' },
						{ key: 'what', header: '변화', width: 90, narrow: 'primary' },
						{ key: 'field', header: '항목', width: 100 },
						{ key: 'before', header: '전', width: 150, grow: true },
						{ key: 'after', header: '후', width: 150, grow: true },
					]}
				>
					{rows.map((x) => (
						<TableRow key={x.key}>
							<TableCell>
								<ResourceLink plain href={`/assets/${x.id}`}>
									{x.tag} {x.name}
								</ResourceLink>
							</TableCell>
							<TableCell>
								<Badge tone={x.what.tone}>{x.what.word}</Badge>
							</TableCell>
							<TableCell>{x.field}</TableCell>
							<TableCell>{narrow ? x.before || '-' : x.before}</TableCell>
							<TableCell>{narrow ? `→ ${x.after || '-'}` : x.after}</TableCell>
						</TableRow>
					))}
				</ResourceTable>
				<Pagination zeroBased page={pages.page} pages={pages.pages} onPageChange={pages.onPage} />
			</Stack>
		</Stack>
	)
}
