package identity

import (
	rosterembedded "github.com/lesomnus/roster/embedded"
)

// document is what Loft needs of roster, release by release: what the roster
// in this process installs it from ([embedded.agent]), and the same document
// as `deploy/roster/app.yaml`, which the operator of a roster beside Loft hands
// to `roster app install --file`. It is written twice because this process
// does not have the file where it runs.
//
// Each entry is what that release added, and the tenant records the last one
// it has had (roster's `docs/apps.md`, *Installing one*). So **a release that
// shipped is never edited**, before launch as after it: a tenant recorded at
// it is given nothing an edit adds. A method Loft newly asks of roster
// ([AllowMethods], [ownVerbs]) is another entry at the end, here and in the
// file.
//
// The lists are written out, and not taken from `standing.Methods` and the
// rest: those change when roster does, and a release does not.
//
// It names no role. The roles Loft ships are written and widened by Loft from
// its own ledger (`policy.Releases`, D90).
var document = rosterembedded.Document{
	Name: Agent,
	Releases: []rosterembedded.Release{
		{
			Allow: []string{
				"/roster.VouchService/Verify",
				"/roster.HolderService/Get",
				"/roster.HolderService/Reaches",
				"/roster.TenantService/Get",
				"/roster.MeService/Get",
				"/roster.EmailService/List",
				"/roster.EmailService/Get",
				"/roster.SyncService/Watch",
			},
			Itself: []string{
				"/roster.RoleService/Add",
				"/roster.RoleService/Get",
				"/roster.RoleService/Widen",
				"/roster.BindingService/Add",
			},
			Serves: []string{"/loft.*/*"},
		},
		{
			// Whose a key sent from a terminal is (D97).
			Allow: []string{"/payday.TokenService/Introspect"},
		},
	},
}
