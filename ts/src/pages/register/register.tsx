import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

import type { AssetAddManyResponse, AssetAddRequest, AssetReadSheetResponse } from '../../../gen/loft/asset_svc_pb.js'
import { AssetService, download, errorText, op, raw } from '../../api.js'
import { useToast } from '../../app/toasts.js'
import { useCatalog } from '../../catalog.js'
import { useAct } from '../../rpc.js'
import { kindWord, word } from '../../words.js'
import RegisterView, { type SheetPreview } from './register.view.js'

/** The form's column for what an AddMany calls a field, as `loft asset add-many` says it. */
const columnOf: Record<string, string> = {
	name: '이름',
	kind: '종류',
	type: '유형',
	type_name: '유형',
	model: '모델',
	model_name: '모델',
	maker: '제조사',
	serial: '시리얼',
	tag: '태그',
	to: '위치태그',
	date_acquired: '취득일',
	date_occurred: '기준일',
	desc: '설명',
	status: '상태',
	condition: '컨디션',
	attributes: '속성',
	custodian: '사용자',
	mode: '배치',
	slot: '자리',
}

/** What each column of the form takes: the form itself is only its header. */
const formColumns: [string, string][] = [
	['이름', '필수'],
	['종류', '물품, 공간, 키트, 그룹. 비우면 유형의 것, 그것도 없으면 물품'],
	['유형', '이름으로. 없는 이름이면 새로 만듭니다(관리자만)'],
	['모델', '이름으로. 없는 이름이면 새로 만듭니다'],
	['제조사', '모델을 찾고 만들 때 함께 봅니다'],
	['시리얼', '제조사가 붙인 번호. 비워도 됩니다'],
	['태그', '비우면 정해 줍니다. 이미 있는 태그는 등록하지 않습니다'],
	['위치태그', '이미 있는 공간의 태그. 공간을 새로 만들지 않습니다'],
	['취득일', '2024-03-01처럼'],
	['기준일', '입고일. 이력이 이날부터입니다. 비우면 오늘'],
	['설명', '자유롭게 적습니다. 비워도 됩니다'],
	['상태', '사용중, 주문, 수리중, 분실, 불용, 폐기. 비우면 사용중'],
	['컨디션', '양호, 손상, 고장. 비우면 양호'],
	['속성.키', "유형의 속성. 열 이름을 '속성.' 다음에 속성 키로 적습니다 (예: 속성.색상)"],
]

type Read = { file: string; sheet: AssetReadSheetResponse; dry?: AssetAddManyResponse }

/** What was picked: what it says, and what registering it would come to. */
function previewOf({ sheet, dry, file }: Read): SheetPreview {
	const line = (i: number): string => String(sheet.lines[i] ?? 0)
	const bad = new Set((dry?.issues ?? []).map((v) => v.item))
	const issue = (where: string, column: string, message: string): string => `${where}${column === '' ? '' : ` ${column}`}: ${message}`
	return {
		file,
		made: [...(dry?.newTypes ?? []).map((v) => `유형 ${v}`), ...(dry?.newModels ?? []).map((v) => `모델 ${v}`)],
		issues: [
			...sheet.issues.map((v) => issue(v.line === 0 ? '시트' : `${v.line}행`, v.column, v.message)),
			...(dry?.issues ?? []).map((v) => issue(`${line(v.item)}행`, columnOf[v.field] ?? v.field, v.message)),
		],
		rows: sheet.items.map((it, i) => ({
			line: line(i),
			tag: dry?.tags[i] ?? it.tag,
			name: it.name,
			kind: word(kindWord, it.kind),
			type: it.typeName,
			model: [it.maker, it.modelName].filter((v) => v !== undefined && v !== '').join(' '),
			where: placeOf(it),
			bad: bad.has(i),
		})),
	}
}

/**
 * Bulk registration (design 9.13): a CSV in loft's form, read by the
 * deployment, shown as what it would register, and registered as one intake.
 * A workbook the deployment refuses unopened, so the page says how to save
 * one as a CSV.
 */
export function Register(): ReactNode {
	const c = useCatalog()
	const go = useNavigate()
	const toast = useToast()
	const act = useAct()
	const [read, setRead] = useState<Read>()
	const [reason, setReason] = useState('')
	const [doing, setDoing] = useState<'read' | 'save'>()
	const [failed, setFailed] = useState<string>()

	const form = async () => {
		try {
			const v = await raw.asset.form({})
			download(v.data, v.name, v.contentType)
		} catch (err) {
			toast(errorText(err), 'bad')
		}
	}

	const pick = async (f: File | undefined) => {
		setRead(undefined)
		setFailed(undefined)
		if (f === undefined) return
		setDoing('read')
		try {
			const data = new Uint8Array(await f.arrayBuffer())
			const sheet = await raw.asset.readSheet({ data })
			const dry = sheet.items.length === 0 ? undefined : await raw.asset.addMany({ items: sheet.items, dryRun: true })
			setRead({ file: f.name, sheet, dry })
		} catch (err) {
			setFailed(errorText(err))
		} finally {
			setDoing(undefined)
		}
	}

	// A write, so through `act`: what is on screen is read again after it --
	// the catalog too, which the types and models it made are new to.
	const register = async () => {
		if (read === undefined || doing !== undefined) return
		setDoing('save')
		const v = await act(AssetService.method.addMany, { items: read.sheet.items, op: op(), reason: reason.trim() }, { timeoutMs: 60_000 })
		setDoing(undefined)
		if (v === undefined) return
		toast(`${v.items.length}개를 등록했습니다`)
		go('/assets')
	}

	return (
		<RegisterView
			may={c.may(AssetService.method.addMany)}
			onForm={() => void form()}
			onFile={(f) => void pick(f)}
			reading={doing === 'read'}
			failed={failed}
			preview={read === undefined ? undefined : previewOf(read)}
			reason={reason}
			onReason={setReason}
			saving={doing === 'save'}
			onRegister={() => void register()}
			columns={formColumns.map(([name, takes]) => ({ name, takes }))}
		/>
	)
}

/** Where a row says its asset goes: a space's tag. */
function placeOf(it: AssetAddRequest): string {
	return it.to?.key.case === 'tag' ? (it.to.key.value.tag ?? '') : ''
}
