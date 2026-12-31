/**
 * A label scanned that is on nothing: printed ahead of time, to be put on
 * something now, or done away with.
 *
 * @module
 */

import { Button, Container, DetailPage, PageHeader, SearchChoice, Section, Stack } from '@lesomnus/nox'
import { useState, type ReactNode } from 'react'

import type { AssetSearch } from '../../app/view.js'

export type LabelViewProps = {
	/** It was done away with, and is put on nothing any more. */
	gone?: boolean
	search: AssetSearch
	/** Back to scanning. */
	onAgain: () => void
	/** Not there for somebody who puts labels on nothing. */
	onBind?: (asset: string) => Promise<void>
}

export default function LabelView(props: LabelViewProps): ReactNode {
	const [asset, setAsset] = useState('')
	const { gone, onBind } = props
	return (
		<DetailPage scrollbarLabel="라벨 스크롤">
			<Container maxWidth={560} gutter={0}>
				<Stack gap="md" paddingTop="md">
					<PageHeader
						title={gone ? '폐기된 라벨' : '아직 아무 자산에도 붙지 않은 라벨'}
						description={
							gone
								? '이 라벨은 폐기되었습니다. 새 라벨을 붙여 주세요.'
								: onBind !== undefined
									? '이 라벨을 붙일 자산을 고르세요.'
									: '관리자에게 이 라벨을 자산에 연결해 달라고 요청하세요.'
						}
					/>
					{!gone && onBind !== undefined ? (
						<Section aria-label="라벨 연결">
							<SearchChoice label="자산" placeholder="태그, 이름, 시리얼로 찾기" value={asset} onChange={setAsset} {...props.search} />
							<Stack direction="row" justify="end" gap="sm" paddingTop="md">
								<Button variant="outline" onClick={props.onAgain} size="large">
									취소
								</Button>
								<Button variant="solid" disabled={asset === ''} onClick={() => onBind(asset)} size="large">
									연결
								</Button>
							</Stack>
						</Section>
					) : (
						<Stack direction="row">
							<Button variant="solid" onClick={props.onAgain} size="large">
								다시 스캔
							</Button>
						</Stack>
					)}
				</Stack>
			</Container>
		</DetailPage>
	)
}
