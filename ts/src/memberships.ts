/**
 * What an asset is a member of, and what of it it leaves going out of use.
 *
 * @module
 */

import { useMemo } from 'react'

import { AssetService, idStr, ref } from './api.js'
import { useRpc } from './rpc.js'

/** A kit or a group an asset is a member of now, as its history says it. */
export type Membership = { id: Uint8Array; name: string; required: boolean }

/**
 * What an asset is a member of now -- the open `member_of` rows of its
 * history it is the source of -- and undefined until that is read: what it
 * may leave as it goes out of use (AssetSetAttributesRequest.leave).
 */
export function useMemberships(id: Uint8Array | undefined): Membership[] | undefined {
	const t = useRpc(AssetService.method.timeline, id === undefined ? null : { ref: ref(id) })
	return useMemo(
		() =>
			t.data?.entries
				.filter((e) => e.kind === 'link' && e.dateSuperseded === undefined && e.dateEnd === undefined && e.detail['kind'] === 'member_of' && e.detail['side'] === 'source')
				.map((e) => ({ id: e.otherId, name: e.otherName, required: e.detail['required'] === 'true' })),
		[t.data],
	)
}

/** What of `members` is left, as a request names it: all but the ones `kept`. */
export function leaving(members: Membership[], kept: string[]): ReturnType<typeof ref>[] {
	return members.filter((m) => !kept.includes(idStr(m.id))).map((m) => ref(m.id))
}
