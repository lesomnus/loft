/**
 * The frame every page is drawn in: the menu beside it, or behind a button on
 * a phone, and above it the search, the scan and the bell.
 *
 * @module
 */

import {
	AppShell,
	BadgedIcon,
	Button,
	ButtonAnchor,
	Card,
	Drawer,
	Icon,
	type IconName,
	NavigationPanelFooter,
	NavigationPanelHeader,
	NavigationPanelRoot,
	NavigationPanelScrollBody,
	NavigationPanelTitle,
	PageSearch,
	PageToolbar,
	PanelItemAnchor,
	SegmentedControl,
	Stack,
	Text,
	type ThemePreference,
} from '@lesomnus/nox'
import { useState, type MouseEventHandler, type ReactNode } from 'react'

import styles from './shell.module.css'

export type Place = { href: string; label: string; icon: IconName }

export type ShellViewProps = {
	workspace: string
	/** Who is signed in. */
	name: string
	places: Place[]
	/** The address the page is at, which marks the place it is in. */
	at: string
	/** How many notices nobody read yet. */
	unread: number
	theme: ThemePreference
	onTheme: (v: ThemePreference) => void
	onSearch: (q: string) => void
	onSignOut: () => void
	/** Every press in the frame, for the app to follow its own links. */
	onClick?: MouseEventHandler
	/** What is said above every page: that it is offline, what is not paid. */
	notices?: ReactNode
	children?: ReactNode
}

export default function ShellView(props: ShellViewProps): ReactNode {
	const [menu, setMenu] = useState(false)
	const [q, setQ] = useState('')

	const places = props.places.map((p) => (
		<PanelItemAnchor
			key={p.href}
			href={p.href}
			aria-current={(p.href === '/' ? props.at === '/' : props.at === p.href || props.at.startsWith(`${p.href}/`)) ? 'page' : undefined}
			onClick={() => setMenu(false)}
		>
			<Stack direction="row" align="center" gap="md">
				<Icon name={p.icon} />
				<Text>{p.label}</Text>
			</Stack>
		</PanelItemAnchor>
	))
	const who = (
		<Stack gap="sm" width="fill">
			<SegmentedControl
				label="화면 밝기"
				size="compact"
				value={props.theme}
				options={[
					{ value: 'system', label: '자동' },
					{ value: 'light', label: '밝게' },
					{ value: 'dark', label: '어둡게' },
				]}
				onChange={(v) => props.onTheme(v as ThemePreference)}
			/>
			<Stack direction="row" align="center" gap="sm">
				<Stack width="fill">
					<PanelItemAnchor href="/me" onClick={() => setMenu(false)}>
						<Text weight="semibold" truncate>
							{props.name}
						</Text>
					</PanelItemAnchor>
				</Stack>
				<Button onClick={props.onSignOut}>로그아웃</Button>
			</Stack>
		</Stack>
	)

	return (
		<AppShell
			onClick={props.onClick}
			navigation={
				<div className={styles.wide}>
					<NavigationPanelRoot aria-label="Loft">
						<NavigationPanelHeader>
							<NavigationPanelTitle>
								<Stack direction="row" align="center" gap="sm">
									<img src="/icon.svg" alt="" width={24} height={24} />
									<Stack width="fill">
										<Text>Loft</Text>
										<Text variant="caption" weight="regular" truncate>
											{props.workspace}
										</Text>
									</Stack>
								</Stack>
							</NavigationPanelTitle>
						</NavigationPanelHeader>
						<NavigationPanelScrollBody scrollbarLabel="메뉴 스크롤">
							<nav aria-label="메뉴">{places}</nav>
						</NavigationPanelScrollBody>
						<NavigationPanelFooter>{who}</NavigationPanelFooter>
					</NavigationPanelRoot>
				</div>
			}
		>
			<PageToolbar
				center={
					<form
						role="search"
						onSubmit={(e) => {
							e.preventDefault()
							props.onSearch(q)
						}}
					>
						<PageSearch aria-label="자산 검색" placeholder="자산 검색" value={q} onChange={(e) => setQ(e.target.value)} />
					</form>
				}
				actions={
					<>
						<ButtonAnchor href="/scan" variant="toolbar" aria-label="스캔">
							<Icon name="scan" />
						</ButtonAnchor>
						<ButtonAnchor href="/notifications" variant="toolbar" aria-label={props.unread > 0 ? `알림, 안 읽은 것 ${props.unread}개` : '알림'}>
							<BadgedIcon
								badge={
									props.unread > 0 ? (
										<Text size={10} weight="semibold" color="danger">
											{props.unread > 99 ? '99+' : props.unread}
										</Text>
									) : undefined
								}
							>
								<Icon name="notification" />
							</BadgedIcon>
						</ButtonAnchor>
					</>
				}
			>
				<div className={styles.phone}>
					<Button variant="toolbar" iconOnly aria-label="메뉴" aria-haspopup="dialog" onClick={() => setMenu(true)}>
						<Icon name="menu" />
					</Button>
				</div>
			</PageToolbar>
			{props.notices}
			{props.children}
			<Drawer open={menu} onClose={() => setMenu(false)} side="left" width={280} aria-label="메뉴">
				<Card fill title={props.workspace} close={() => setMenu(false)} closeLabel="메뉴 닫기">
					<Stack gap="lg">
						<nav aria-label="메뉴">{places}</nav>
						{who}
					</Stack>
				</Card>
			</Drawer>
		</AppShell>
	)
}
