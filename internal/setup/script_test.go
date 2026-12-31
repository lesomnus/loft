package setup_test

import (
	"bytes"
	"testing"

	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/status"

	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/payday/pdtest"

	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/ent/holder"
	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/internal/setup"
	"github.com/lesomnus/loft/server/policy"
	"github.com/lesomnus/loft/wasm/schema"
)

// TestTheSandboxStartsOnTheDemo is how `wasm` starts, but in a process: the
// demo made on one database and put into another as a script, on a roster that
// has nobody.
func TestTheSandboxStartsOnTheDemo(t *testing.T) {
	x, ctx := require.New(t), t.Context()
	server := func() *cmd.Server {
		c := cmd.Config{
			Db:    config.DbConfig{Driver: "sqlite3", Dsn: "file:" + t.TempDir() + "/loft.db?_pragma=foreign_keys(1)&_pragma=synchronous(off)"},
			Watch: config.WatchConfig{Broker: config.BrokerMemory},
		}
		c.Auth.Roster.Db.Driver, c.Auth.Roster.Db.Dsn = pdtest.DB(t)
		s, err := cmd.Build(ctx, c)
		x.NoError(err)
		t.Cleanup(func() { s.Close() })
		x.NoError(schema.Load(ctx, s.Db))
		return s
	}

	from := server()
	tenant, owner, _, err := from.Identity.MakeTenant(ctx, "Loft 데모", identity.RosterAdministrator, "관리자")
	x.NoError(err)
	_, err = setup.PutUp(ctx, from, setup.Workspace{
		Tenant: tenant, Name: tenant.Name, Owner: owner, Person: owner.Name,
		Demo: true, Say: func(string, ...any) {},
	})
	x.NoError(err)
	var script bytes.Buffer
	x.NoError(setup.Script(ctx, from.Db, &script))

	s := server()
	_, err = s.Db.ExecContext(ctx, script.String())
	x.NoError(err)
	x.NoError(setup.Again(ctx, s))

	// The same rows, word for word.
	var again bytes.Buffer
	x.NoError(setup.Script(ctx, s.Db, &again))
	x.Equal(script.String(), again.String())

	// And its people may do here what they could there.
	hs, err := s.Ent.Holder.Query().Where(holder.DateErasedIsNil()).All(ctx)
	x.NoError(err)
	x.Greater(len(hs), 50)
	manager, _ := policy.RoleOf("manager")
	for _, h := range hs {
		x.NoError(s.Identity.Held(ctx, pdid.Id(h.Id), h.DateCreated), h.Alias)
		for _, m := range manager.Methods {
			want := from.Identity.Reach().May(ctx, pdid.Id(h.Id), m)
			got := s.Identity.Reach().May(ctx, pdid.Id(h.Id), m)
			x.Equal(status.Code(want), status.Code(got), "@%s %s", h.Alias, m)
		}
	}
}
