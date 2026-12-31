/**
 * Bulk registration: a sheet in loft's form is given, shown as what it would
 * register -- every issue by its line -- and registered as one intake when
 * nothing stops it. Under it, what the form takes.
 *
 * @module
 */

import {
	Alert,
	Badge,
	Button,
	DetailPage,
	EmptyState,
	FileField,
	FormField,
	PageHeader,
	ResourceTable,
	Section,
	SectionHeading,
	Skeleton,
	Stack,
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
	Text,
} from '@lesomnus/nox'
import type { ReactNode } from 'react'

import { phoneRows, useNarrow } from '../../app/hooks.js'

export type SheetRow = {
	/** The line of the sheet it is on. */
	line: string
	tag: string
	name: string
	kind: string
	type: string
	model: string
	where: string
	/** Something is the matter with it. */
	bad: boolean
}

export type SheetPreview = {
	file: string
	rows: SheetRow[]
	/** What registering it makes besides: `유형 삼각대`. */
	made: string[]
	/** Each by where it is: `3행 태그: 이미 있는 자산의 것입니다`. */
	issues: string[]
}

export type RegisterViewProps = {
	/** Whether the person signed in may register at all. */
	may: boolean
	onForm: () => void
	onFile: (file: File | undefined) => void
	/** The sheet is being read. */
	reading: boolean
	/** Why the sheet could not be read. */
	failed?: string
	preview?: SheetPreview
	reason: string
	onReason: (v: string) => void
	/** It is being registered. */
	saving: boolean
	onRegister: () => void
	/** What each column of the form takes. */
	columns: { name: string; takes: string }[]
}

export default function RegisterView(props: RegisterViewProps): ReactNode {
	const narrow = useNarrow()
	const { preview } = props
	if (!props.may) {
		return (
			<DetailPage scrollbarLabel="대량 등록 스크롤">
				<EmptyState titleAs="h1" title="대량 등록을 할 수 있는 역할이 없습니다." />
			</DetailPage>
		)
	}
	const n = preview?.rows.length ?? 0
	return (
		<DetailPage scrollbarLabel="대량 등록 스크롤">
			<Stack gap="md" paddingTop="md">
				<PageHeader
					title="대량 등록"
					description="loft 양식의 시트로 새 자산을 한 번에 등록합니다. 이미 있는 자산은 고치지 않습니다."
					actions={<Button onClick={props.onForm}>양식 내려받기</Button>}
				/>
				<Section>
					<FileField label="시트" hint="양식에 맞춰 적어 CSV로 저장한 파일" accept=".csv,text/csv" disabled={props.reading || props.saving} onFilesChange={([file]) => props.onFile(file)} />
				</Section>
				{props.failed !== undefined && <Alert tone="danger">{props.failed}</Alert>}
				{props.reading && <Skeleton variant="rect" height={160} />}
				{preview !== undefined && (
					<Section>
						<SectionHeading title="미리 보기" />
						<Text variant="caption" as="p">
							{preview.file}
						</Text>
						<Text as="p">
							{n === 0 ? '등록할 행이 없습니다.' : `${n}개를 등록합니다.`}
							{preview.made.length > 0 && ` 새로 만듦: ${preview.made.join(', ')}`}
						</Text>
						{preview.issues.length > 0 && (
							<Alert tone="danger" title={`문제가 ${preview.issues.length}건 있습니다. 시트를 고쳐 다시 올리세요.`}>
								<Stack gap="xs">
									{preview.issues.map((v, i) => (
										<Text key={i} as="p">
											{v}
										</Text>
									))}
								</Stack>
							</Alert>
						)}
						{n > 0 && (
							<ResourceTable
								label="등록할 자산"
								collapseAt={760}
								fillHeight={false}
								style={narrow ? phoneRows : undefined}
								columns={[
									{ key: 'line', header: '행', width: 90, narrow: 'primary' },
									{ key: 'tag', header: '태그', width: 100 },
									{ key: 'name', header: '이름', width: 160, grow: true, narrow: 'primary' },
									{ key: 'kind', header: '종류', width: 70 },
									{ key: 'type', header: '유형', width: 90 },
									{ key: 'model', header: '모델', width: 100 },
									{ key: 'where', header: '위치', width: 120 },
								]}
							>
								{preview.rows.map((r) => (
									<TableRow key={r.line}>
										<TableCell>
											{narrow ? `${r.line}행` : r.line} {r.bad && <Badge tone="danger">문제</Badge>}
										</TableCell>
										<TableCell>
											<Text variant="mono">{r.tag}</Text>
										</TableCell>
										<TableCell>{r.name}</TableCell>
										<TableCell>{r.kind}</TableCell>
										<TableCell>{r.type}</TableCell>
										<TableCell>{r.model}</TableCell>
										<TableCell>{r.where}</TableCell>
									</TableRow>
								))}
							</ResourceTable>
						)}
						<FormField label="사유" hint="이력에 남습니다. 예: 10월 입고">
							<input value={props.reason} onChange={(e) => props.onReason(e.target.value)} />
						</FormField>
						<Stack direction="row" justify="end">
							<Button variant="solid" disabled={n === 0 || preview.issues.length > 0} loading={props.saving} onClick={props.onRegister}>
								{n}개 등록
							</Button>
						</Stack>
					</Section>
				)}
				<Section>
					<SectionHeading title="양식" />
					<Text variant="caption" as="p">
						한 줄에 자산 하나씩 적습니다. 새 자산만 등록하고, 이미 있는 자산은 고치지 않습니다. 엑셀에서 적었으면 저장할 때 파일 형식을 'CSV UTF-8(쉼표로 분리)'로 고릅니다. 엑셀 파일(.xlsx)은 받지 않습니다.
					</Text>
					<Text variant="caption" as="p">
						시리얼·태그·속성이 숫자뿐이면, 적기 전에 그 열의 셀 서식을 텍스트로 바꿉니다. 그러지 않으면 엑셀이 앞의 0을 지우고, 긴 숫자를 3.57951E+14처럼 줄여 저장합니다.
					</Text>
					<Table aria-label="양식의 열" stickyHeader={false}>
						<TableHeader>
							<TableRow>
								<TableHead style={{ width: 100 }}>열</TableHead>
								<TableHead>적는 것</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							{props.columns.map((c) => (
								<TableRow key={c.name}>
									<TableCell>{c.name}</TableCell>
									<TableCell>{c.takes}</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</Section>
			</Stack>
		</DetailPage>
	)
}
