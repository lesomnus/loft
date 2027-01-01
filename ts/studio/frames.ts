/**
 * The views that frame tabs, and what each tab of theirs holds: the views that
 * draw it, by file. Studio loses what a page put into a frame when it is
 * loaded again with the frame open by itself, and then draws these with their
 * example values (`setup.tsx`).
 *
 * By the key Studio has for a component. The first tab is the one a page opens
 * on. `npm run check` holds this to the pages (`check.mjs`), which runs it, so
 * it imports nothing.
 *
 * @module
 */
export const frames: Record<string, Record<string, string[]>> = {
	'src/pages/reservations/reservations.view.tsx#ReservationsView': {
		calendar: ['tabs/calendar'],
		mine: ['tabs/bookings'],
		approve: ['tabs/approvals'],
		all: ['tabs/bookings'],
	},
	'src/pages/reports/reports.view.tsx#ReportsView': {
		assets: ['tabs/census'],
		loans: ['tabs/loans'],
		bookings: ['tabs/usage'],
		counts: ['tabs/counts'],
		stock: ['tabs/flow'],
	},
	'src/pages/spaces/spaces.view.tsx#SpacesView': {
		now: ['tabs/now'],
		then: ['tabs/then'],
		diff: ['tabs/diff'],
	},
	'src/pages/settings/settings.view.tsx#SettingsView': {
		types: ['tabs/types'],
		models: ['tabs/models'],
		bookables: ['tabs/bookables'],
		labels: ['tabs/labels'],
		events: ['tabs/events'],
		audit: ['tabs/audit'],
		access: ['tabs/access'],
		workspace: ['tabs/name', 'tabs/place', 'tabs/keep'],
		billing: ['tabs/payer', 'tabs/usage'],
	},
}
