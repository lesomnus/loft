// Package setup is how a deployment gets its first rows: the workspace, its
// owner and the types an asset register starts with, and with them the demo
// people and things. `loft init` puts them in a database, and the sandbox
// (`wasm`) in the page's, which is why they are not in `cli`: that links what
// a process runs on.
//
// It writes through [cmd.Server.Base] and [cmd.Server.Ungated], so it is for
// those two and nothing a caller reaches.
package setup

import (
	"cmp"
	"context"
	"fmt"
	"strings"

	"github.com/lesomnus/z"
	"github.com/protobuf-orm/ent/dialect"
	"github.com/protobuf-orm/protoc-gen-orm-ent/runtime/enttx"

	"github.com/lesomnus/payday/frame"
	"github.com/lesomnus/payday/pdid"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/server/policy"
	"github.com/lesomnus/loft/server/tenancy"
)

// Workspace is what [PutUp] puts up: the tenant at roster, and its owner
// there.
type Workspace struct {
	Tenant identity.Tenant
	// Name is the workspace's.
	Name string

	Owner identity.Person
	// Person is what the owner is called here, and Email the address on their
	// person record.
	Person, Email string

	// Demo fills it with people and things to try it on, on the roster in
	// this process. DemoPassword is what each of them signs in with; empty
	// gives them no way in, where nobody signs in by one.
	Demo         bool
	DemoPassword string

	// Say is told what was done, a line at a time.
	Say func(format string, vs ...any)
}

// PutUp is what `loft init` does once it has the tenant at roster and its
// owner there: the workspace and the owner's membership of it ([rows]), then
// -- as the owner, through the domain layer, so that what it writes reads as
// theirs -- what an asset register starts with, and with `Demo` people and
// things to try it on.
func PutUp(ctx context.Context, s *cmd.Server, w Workspace) (*app.Tenant, error) {
	ws, h, err := rows(ctx, s, w.Tenant, w.Name, w.Owner, w.Person, w.Email)
	if err != nil {
		return nil, err
	}

	// The roles Loft ships, into the tenant at roster, and its first owner
	// bound to the owner's (#327's decisions 9, 31, D89): from then on they
	// are the tenant's, to change in roster's screens. A role the tenant has
	// under its alias already is the tenant's, and left as it is.
	wrote, err := s.Identity.WriteRoles(ctx, policy.Roles)
	if err != nil {
		return nil, fmt.Errorf("roster: %w", err)
	}
	if len(wrote) > 0 {
		w.Say("roles     %s, written at roster\n", strings.Join(wrote, ", "))
	}
	owns, _ := policy.RoleOf("owner")
	if err := s.Identity.Bind(ctx, owns.Alias, w.Owner.Id); err != nil {
		return nil, fmt.Errorf("roster: %w", err)
	}

	tid, _ := pdid.From(ws.GetId())
	hid, _ := pdid.From(h.GetId())
	ctx = frame.Into(ctx, frame.New(hid, tid, frame.Whole()).WithScope(frame.Only(tid)).WithRow(h))
	if err := tenancy.SetUp(ctx, s.Ungated); err != nil {
		return nil, err
	}
	if w.Demo {
		if err := fill(ctx, s, w.DemoPassword, w.Say); err != nil {
			return nil, fmt.Errorf("demo: %w", err)
		}
	}

	return ws, nil
}

// rows puts up the workspace `init` makes -- the tenant at roster, by
// its identifier and alias -- and its owner's membership, by theirs at roster,
// and person record: one transaction.
func rows(ctx context.Context, s *cmd.Server, t identity.Tenant, name string, p identity.Person, person, email string) (*app.Tenant, *app.Holder, error) {
	tdrv, tx, err := dialect.BeginTx(ctx, s.Drv)
	if err != nil {
		return nil, nil, err
	}
	defer tx.Rollback()
	base, err := enttx.Rebind(s.Base, tdrv)
	if err != nil {
		return nil, nil, err
	}

	// Its roles at roster are as this release has them once [PutUp] has
	// written them, and given what each release after it adds (D90).
	ws, err := base.Tenant().Add(ctx, app.TenantAddRequest_builder{
		Id: t.Id.Bytes(), Alias: t.Alias, Name: name,
		RolesRelease: z.Ptr(policy.Releases.Latest()),
	}.Build())
	if err != nil {
		return nil, nil, fmt.Errorf("workspace @%s: %w", t.Alias, err)
	}
	tenant := app.TenantRef_builder{Id: ws.GetId()}.Build()
	h, err := base.Holder().Add(ctx, app.HolderAddRequest_builder{
		Id:     p.Id.Bytes(),
		Tenant: tenant,
		Alias:  p.Alias,
		Name:   cmp.Or(person, p.Alias),
	}.Build())
	if err != nil {
		return nil, nil, fmt.Errorf("holder %q: %w", p.Alias, err)
	}
	if _, err := base.Party().Add(ctx, app.PartyAddRequest_builder{
		Tenant: tenant,
		Name:   cmp.Or(person, p.Alias),
		Kind:   "person",
		Email:  email,
		Holder: app.HolderRef_builder{Id: h.GetId()}.Build(),
	}.Build()); err != nil {
		return nil, nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, nil, err
	}

	return ws, h, nil
}
