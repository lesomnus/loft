package setup

import (
	"context"
	"fmt"

	"github.com/lesomnus/payday/pdid"

	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/ent/holder"
	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/server/policy"
)

// Again puts the demo's people back at a roster that has nobody, for the
// workspace [PutUp] made with them: the tenant, its members and what each may
// call, by the identifiers they have here. The sandbox keeps Loft's database
// between starts and has a new roster at each (`wasm`).
//
// What they may call is what the demo gave them, since Loft keeps no role
// (D89) and a sandbox has no screens to have changed one in. Somebody
// forgotten since is not put back.
func Again(ctx context.Context, s *cmd.Server) error {
	ws, err := s.Ent.Tenant.Query().Only(ctx)
	if err != nil {
		return fmt.Errorf("the workspace: %w", err)
	}
	if _, err := s.Identity.EnsureTenant(ctx, identity.Tenant{Id: pdid.Id(ws.Id), Name: ws.Name}); err != nil {
		return fmt.Errorf("roster: %w", err)
	}

	if _, err := s.Identity.WriteRoles(ctx, policy.Roles); err != nil {
		return fmt.Errorf("roster: %w", err)
	}

	roles := map[string]string{identity.RosterAdministrator: "owner"}
	for _, p := range demoPeople() {
		roles[p.alias] = p.role
	}
	hs, err := s.Ent.Holder.Query().Where(holder.DateErasedIsNil()).All(ctx)
	if err != nil {
		return err
	}
	people := make([]identity.Placed, 0, len(hs))
	for _, h := range hs {
		// None, for somebody the demo did not make.
		r, _ := policy.RoleOf(roles[h.Alias])
		people = append(people, identity.Placed{
			Adoptee: identity.Adoptee{Id: pdid.Id(h.Id), Alias: h.Alias, Name: h.Name},
			Role:    r.Alias,
		})
	}
	if err := s.Identity.Place(ctx, people); err != nil {
		return fmt.Errorf("roster: %w", err)
	}
	return nil
}
