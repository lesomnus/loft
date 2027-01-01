/**
 * The workspace itself, for its owner: what it is called (D58) -- after its
 * owner, for one with no name of its own (D57) -- where it is, and how long
 * it keeps its history. Closing it, restoring it and taking all of it out are
 * its operator's (D83), and no door of this page's.
 *
 * @module
 */

import type { Timestamp } from '@bufbuild/protobuf/wkt'
import { Alert, Skeleton } from '@lesomnus/nox'
import { useMemo, useState, type ReactNode } from 'react'

import type { Party } from '../../../gen/loft/org_pb.js'
import type { Tenant } from '../../../gen/loft/payday/tenant_pb.js'
import type { TenantPreviewResponse } from '../../../gen/loft/payday/tenant_svc_pb.js'
import { TenantService, dateOf, daysWord, errorText, fmt, ref } from '../../api.js'
import { loaded, type Option } from '../../app/view.js'
import { useCatalog } from '../../catalog.js'
import { useAct, useRpc } from '../../rpc.js'
import KeepView from './tabs/keep.view.js'
import NameView from './tabs/name.view.js'
import PlaceView from './tabs/place.view.js'

export function WorkspaceTab(): ReactNode {
	const c = useCatalog()
	const id = c.me.tenant?.id
	const t = useRpc(TenantService.method.get, id === undefined ? null : { ref: ref(id) })
	if (t.data === undefined) return t.state === 'error' ? <Alert tone="danger">{errorText(t.error)}</Alert> : <Skeleton variant="rect" height={480} />
	return (
		<>
			<Name t={t.data} />
			<Place t={t.data} />
			<Keep t={t.data} />
		</>
	)
}

/** Saves what the workspace says of itself, and draws the page again: whatever says it -- its name, a date -- says it from its first draw. */
function useConfigure(t: Tenant): (v: { name?: string; timezone?: string; currency?: string; noShowMinutes?: number; keepDays?: number; accessKeepDays?: number; restoreDays?: number }) => Promise<void> {
	const act = useAct()
	return async (v) => {
		if ((await act(TenantService.method.configure, { ref: ref(t.id), ...v }, { ok: '저장했습니다.' })) !== undefined) location.reload()
	}
}

/**
 * The people of the workspace whose names are in `name`. What a workspace is
 * called is nobody's (payday#180): the trail and the history keep it as it is,
 * past anything that forgets a person named in it.
 */
function peopleIn(name: string, parties: Party[]): string[] {
	const found = new Set<string>()
	for (const p of parties) {
		const n = p.name.trim()
		// A name of one character is in too many words to say anything.
		if (p.kind === 'person' && [...n].length > 1 && name.includes(n)) found.add(n)
	}
	return [...found]
}

/**
 * What the workspace is called, its owner's to say (D58): a name of its own,
 * or none -- and then it is called by its address (D89; D57 called it after
 * its owner). The name is kept as
 * it is wherever its changes are, so the page asks for no person's, and says
 * so of one with somebody of the workspace in it; its address is an
 * operator's to move.
 */
function Name(props: { t: Tenant }): ReactNode {
	const c = useCatalog()
	const save = useConfigure(props.t)
	return <NameView name={props.t.name} called={c.me.workspaceName} address={props.t.alias} peopleIn={(v) => peopleIn(v, c.parties)} onSave={(name) => save({ name })} />
}

/**
 * What a choice of a workspace's zone or currency offers: the deployment's,
 * said as far as the page can know it -- what the workspace is told in while
 * it says nothing itself -- then what the browser knows, and what the
 * workspace says though the browser knows nothing of it, or saving would say
 * something else.
 */
function offered(known: string[], has: string, told: string): Option[] {
	const all = has === '' || known.includes(has) ? known : [has, ...known]
	return [{ value: '', label: has === '' ? `기본값 (${told})` : '기본값' }, ...all.map((v) => ({ value: v, label: v }))]
}

/**
 * Where the workspace is, and how long a room waits for whoever booked it: the
 * workspace's own settings, its owner's to say (#144). Empty is the
 * deployment's.
 */
function Place(props: { t: Tenant }): ReactNode {
	const { t } = props
	const { me } = useCatalog()
	const save = useConfigure(t)
	const timezones = useMemo(() => offered(Intl.supportedValuesOf('timeZone'), t.timezone, me.timezone), [t.timezone, me.timezone])
	const currencies = useMemo(() => offered(Intl.supportedValuesOf('currency'), t.currency, me.currency), [t.currency, me.currency])
	return (
		<PlaceView
			place={{ timezone: t.timezone, currency: t.currency, noShow: t.noShowMinutes > 0 ? String(t.noShowMinutes) : '', unchecked: t.noShowMinutes < 0 }}
			timezones={timezones}
			currencies={currencies}
			onSave={(v) => save({ timezone: v.timezone, currency: v.currency, noShowMinutes: v.unchecked ? -1 : v.noShow.trim() === '' ? 0 : Number(v.noShow) })}
		/>
	)
}

/** What a retention pass takes, by kind, as a person says it. */
const takesWord: Record<string, string> = {
	placements: '위치 기록',
	links: '관계 기록',
	stewardships: '담당 기록',
	facts: '속성 기록',
	events: '작업 기록',
	reservations: '끝난 예약',
	custodies: '돌려받은 지급·대여',
	counts: '닫힌 실사',
	work_orders: '끝난 작업',
	stock_movements: '재고 이동',
	attachments: '첨부',
}

const waiting = (from: Timestamp | undefined): boolean => (dateOf(from)?.getTime() ?? 0) > Date.now()

/** What is kept now, and a shorter window that waits out the deployment's grace. */
function keptNow(v: TenantPreviewResponse): string {
	return [
		`접속기록은 지금 ${v.accessKeepDays > 0 ? `${daysWord(v.accessKeepDays)} 보관합니다` : '영원히 보관합니다'}.`,
		v.accessFloorDays > 0 ? `법이 정한 ${daysWord(v.accessFloorDays)}보다 짧게 둘 수 없습니다.` : '',
		waiting(v.dateKeepEffective) ? `줄인 이력 보관 기간은 ${fmt(v.dateKeepEffective, 'date')}부터 적용됩니다.` : '',
		waiting(v.dateAccessKeepEffective) ? `줄인 접속기록 보관 기간은 ${fmt(v.dateAccessKeepEffective, 'date')}부터 적용됩니다.` : '',
	]
		.filter((s) => s !== '')
		.join(' ')
}

/**
 * What a change of the windows would take, and from when, before it is saved:
 * of the history, as it is now, what a retention pass takes then; of the
 * access record, how long it is kept from when.
 */
function foreseen(v: TenantPreviewResponse, of: { history: boolean; access: boolean }): string[] {
	const takes = Object.entries(v.keepTakes).filter(([, n]) => n > 0)
	const history =
		v.keepDays > 0
			? `저장하면 ${fmt(v.dateKeepEffective, 'date')}부터 ${daysWord(v.keepDays)}보다 오래된 이력이 지워집니다${
					takes.length > 0 ? `: ${takes.map(([k, n]) => `${takesWord[k] ?? k} ${n}건`).join(', ')} (지금 있는 이력으로 셈).` : '. 지금 있는 이력 가운데 그때 지워질 것은 없습니다.'
				}`
			: '저장하면 이력을 영원히 보관합니다.'
	const access =
		v.accessKeepDays > 0 ? `저장하면 ${fmt(v.dateAccessKeepEffective, 'date')}부터 ${daysWord(v.accessKeepDays)}이 지난 접속기록이 지워집니다.` : '저장하면 접속기록을 영원히 보관합니다.'
	return [
		of.history ? history : '',
		of.access ? access : '',
		v.apply ? '' : '이 배포는 아직 보관 기간으로 기록을 지우지 않습니다. 지우게 되면 위와 같이 지워집니다.',
		v.held ? '법적 보존이 걸려 있어, 풀릴 때까지 아무것도 지우지 않습니다.' : '',
	].filter((s) => s !== '')
}

/**
 * How long the workspace keeps its history and its access record, and may be
 * restored once closed: its owner's to say (D36). What is kept is what is
 * seen. Before a change is saved the page says what it would take and from
 * when (`TenantService.Preview`): a shorter window waits out the deployment's
 * grace, keeping the longer one meanwhile.
 */
function Keep(props: { t: Tenant }): ReactNode {
	const { t } = props
	const c = useCatalog()
	const save = useConfigure(t)
	const said = (n: number): string => (n > 0 ? String(n) : '')
	const [keep, setKeep] = useState({ history: said(t.keepDays), access: said(t.accessKeepDays), restore: said(t.restoreDays) })
	const days = (v: string): number => (v.trim() === '' ? 0 : Number(v))
	const asked = { keepDays: days(keep.history), accessKeepDays: days(keep.access) }
	const changed = { history: asked.keepDays !== t.keepDays, access: asked.accessKeepDays !== t.accessKeepDays }
	const now = useRpc(TenantService.method.preview, { ref: ref(t.id) })
	const next = useRpc(TenantService.method.preview, changed.history || changed.access ? { ref: ref(t.id), ...asked } : null)
	return (
		<KeepView
			keep={keep}
			onChange={setKeep}
			restoreNow={daysWord(c.me.restoreDays)}
			now={loaded(now, keptNow)}
			foreseen={changed.history || changed.access ? loaded(next, (v) => foreseen(v, changed)) : undefined}
			onSave={() => save({ ...asked, restoreDays: days(keep.restore) })}
		/>
	)
}
