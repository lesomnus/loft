/**
 * What somebody was told, the latest first.
 *
 * @module
 */

import { Badge, Button, DetailPage, List, ListItem, PageHeader, Section, Stack } from '@lesomnus/nox'
import type { ReactNode } from 'react'

import type { Loaded } from '../../app/view.js'

/** `when` is how long ago, and `at` the moment. `href` is what it is about. */
export type Notice = { id: string; name: string; text: string; when: string; at: string; unread: boolean; href?: string }

export type NotificationsViewProps = {
	/** How many are not read, once it is known. */
	unread?: number
	notices: Loaded<Notice[]>
	/** One not read yet was pressed; what it is about opens by its `href`. */
	onRead: (id: string) => void
	onReadAll: () => Promise<void>
}

export default function NotificationsView(props: NotificationsViewProps): ReactNode {
	const { notices } = props
	return (
		<DetailPage scrollbarLabel="알림 스크롤">
			<Stack gap="md" paddingTop="md">
				<PageHeader
					title="알림"
					description={props.unread === undefined ? undefined : `읽지 않음 ${props.unread}`}
					actions={<Button onClick={props.onReadAll}>모두 읽음</Button>}
				/>
				<Section aria-label="받은 알림">
					<List dividers aria-label="받은 알림" query={notices} empty="알림이 없습니다.">
						{notices.data?.map((n) => (
							<ListItem
								key={n.id}
								href={n.href}
								onClick={n.unread ? () => props.onRead(n.id) : undefined}
								truncate={false}
								title={n.name}
								description={n.text}
								metadata={`${n.when} · ${n.at}`}
								trailing={
									n.unread && (
										<Badge tone="info" size="xs">
											새 알림
										</Badge>
									)
								}
							/>
						))}
					</List>
				</Section>
			</Stack>
		</DetailPage>
	)
}
