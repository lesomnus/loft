import { Badge, Button, ButtonAnchor, EmptyState, Grid, Icon, List, ListItem, Section, SectionHeading, Stack, Text, Tree } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import { useNarrow } from '../../../app/hooks.js'
import type { Loaded, Mark } from '../../../app/view.js'

export type SpaceNode = {
	id: string
	name: string
	/** From the top, as names: what tells its place in the tree without seeing it. */
	path: string
	/** What type of space it is. */
	type: string
	/** The space it is in; none at the top. */
	parent?: string
}

export type SpaceContents = {
	path: string
	/** What its type says of it, in a line. */
	about: string
	/** Everything under it, however deep. */
	total?: number
	items: Loaded<{ id: string; tag: string; name: string; /** What kind it is and who has it. */ note: string; state: Mark }[]>
}

export type NowViewProps = {
	/** Those in one space in the order they are drawn. */
	spaces: SpaceNode[]
	picked: string
	/** Empty goes back to none. */
	onPick: (id: string) => void
	/** What is in the one picked; not there while none is. */
	contents?: SpaceContents
}

export default function NowView(props: NowViewProps): ReactNode {
	const { spaces, picked, contents } = props
	// A phone has room for the tree or for what is in a space.
	const narrow = useNarrow()
	// The way back has the focus once somebody came by the tree, and not in a page that opens on a space.
	const [came, setCame] = useState(false)
	const pick = (id: string) => {
		setCame(true)
		props.onPick(id)
	}

	const tree = (
		<Section>
			<SectionHeading title="공간 구조" />
			{spaces.length === 0 && <EmptyState size="compact" titleAs="p" title="공간이 없습니다." description="자산 등록에서 종류를 '공간'으로 만들어 보세요." />}
			{spaces.length > 0 && (
				<Tree
					aria-label="공간 구조"
					size="compact"
					defaultExpanded="all"
					value={picked === '' ? null : picked}
					onValueChange={pick}
					items={spaces.map((s) => ({ id: s.id, parentId: s.parent, 'aria-label': s.path, leading: <Icon name="place" color="muted" />, title: s.name, description: s.type }))}
				/>
			)}
		</Section>
	)

	const inside =
		contents === undefined ? (
			<Section aria-label="안에 있는 것">
				<EmptyState size="compact" titleAs="p" title="왼쪽에서 공간을 고르세요." />
			</Section>
		) : (
			<Section>
				<SectionHeading title={contents.path} />
				<Stack direction="row" wrap gap="sm">
					<ButtonAnchor size="compact" href={`/assets/${picked}`}>
						공간 상세
					</ButtonAnchor>
					<ButtonAnchor size="compact" href={`/assets?within=${picked}`}>
						하위 전체 {contents.total}개
					</ButtonAnchor>
				</Stack>
				{contents.about !== '' && <Text variant="caption">{contents.about}</Text>}
				<List
					dividers
					aria-label="바로 안에 있는 것"
					query={contents.items}
					empty="비어 있습니다."
				>
					{contents.items.data?.map((a) => (
						<ListItem key={a.id} href={`/assets/${a.id}`} title={`${a.tag} ${a.name}`} metadata={a.note} trailing={<Badge tone={a.state.tone}>{a.state.word}</Badge>} />
					))}
				</List>
			</Section>
		)

	if (narrow) {
		return contents === undefined ? (
			tree
		) : (
			<Stack gap="sm">
				<Stack direction="row">
					<Button autoFocus={came} onClick={() => pick('')}>
						← 공간 구조
					</Button>
				</Stack>
				{inside}
			</Stack>
		)
	}
	return (
		<Grid columns={[340, '1fr']} gap="md" align="start">
			{tree}
			{inside}
		</Grid>
	)
}
