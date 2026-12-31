/**
 * What a download is for (loft#136). A download hands people's data out to be
 * kept somewhere else, so it says why, and the access record keeps it beside
 * who took what: the server refuses one that does not. What asks for it is
 * `components/reason-dialog.view.tsx`.
 */
import { encodeBinaryHeader } from '@connectrpc/connect'

/**
 * The header a call says it in: payday's `access.ReasonKey`. A `-bin` key, so
 * the reason is any text, base64 on the wire -- a header is ASCII, and a
 * browser refuses to send one that is not.
 */
export const reasonHeader = 'payday-reason-bin'

/** A reason as a call's options carry it. */
export function reasoned(why: string): { headers: Record<string, string> } {
	return { headers: { [reasonHeader]: encodeBinaryHeader(why) } }
}
