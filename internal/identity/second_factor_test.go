package identity

import (
	"crypto/rand"
	"encoding/base64"
	"io"
	"log/slog"
	"net"
	"strings"
	"testing"

	"github.com/lesomnus/z"
	"github.com/stretchr/testify/require"

	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/payday/pdtest"
	rostercli "github.com/lesomnus/roster/cli"
	rostercmd "github.com/lesomnus/roster/cmd"
	"github.com/lesomnus/roster/rstr"
)

// keyring is a roster deployment of its own with a key to keep second factors
// under (`vouch.keys`), which a tenant has to have to ask one of everybody: its
// tenant acme with kim in it, whose password is [pw], and acme's own key for
// Loft's holder there.
func keyring(t *testing.T) (s *rostercmd.Server, addr string, acme pdid.Id, key string) {
	t.Helper()
	x := require.New(t)
	ctx := t.Context()

	drv, dsn := pdtest.DB(t)
	cdrv, cdsn := pdtest.DB(t)
	ring := make([]byte, 32)
	_, err := rand.Read(ring)
	x.NoError(err)
	c := rostercmd.Config{
		Db:      config.DbConfig{Driver: drv, Dsn: dsn},
		Watch:   config.WatchConfig{Broker: config.BrokerMemory},
		Control: rostercmd.ControlConfig{Db: config.DbConfig{Driver: cdrv, Dsn: cdsn}},
		Vouch:   rostercmd.VouchConfig{Keys: []string{"one:" + base64.StdEncoding.EncodeToString(ring)}},
	}
	k := rostercli.NewCmdInit(&c)
	k.Writer = io.Discard
	x.NoError(k.Run(ctx, nil))

	s, err = rostercmd.Build(ctx, c)
	x.NoError(err)
	t.Cleanup(func() { s.Close() })
	v, err := s.Ungated.Tenant().Add(ctx, rstr.TenantAddRequest_builder{Alias: "acme"}.Build())
	x.NoError(err)
	acme, err = pdid.From(v.GetId())
	x.NoError(err)
	tref := rstr.TenantRef_builder{Id: acme.Bytes()}.Build()
	kim, err := s.Ungated.Holder().Add(ctx, rstr.HolderAddRequest_builder{Tenant: tref, Alias: "kim"}.Build())
	x.NoError(err)
	_, err = s.Ungated.Credential().Set(ctx, rstr.CredentialSetRequest_builder{
		Holder: rstr.HolderRef_builder{Id: kim.GetId()}.Build(), Kind: "password", Secret: []byte(pw),
	}.Build())
	x.NoError(err)

	c.Client.As = "admin"
	x.NoError(rostercli.NewCmdApp(&c).Run(ctx, []string{"install", "--tenant", "acme", "--allow", strings.Join(AllowMethods, ","), "--serves", LoftMethods, "--administer", RosterAdministrator, Agent}))
	issued, err := s.Ungated.ApiKey().Issue(ctx, rstr.ApiKeyIssueRequest_builder{
		Holder: rstr.HolderRef_builder{Slug: rstr.HolderRefBySlug_builder{Alias: z.Ptr(Agent), Tenant: tref}.Build()}.Build(),
		Name:   "loft", Methods: AgentMethods,
	}.Build())
	x.NoError(err)

	g, err := s.Grpc(ctx, rostercmd.Config{})
	x.NoError(err)
	l, err := net.Listen("tcp", "127.0.0.1:0")
	x.NoError(err)
	go g.Serve(l)
	t.Cleanup(g.Stop)

	return s, l.Addr().String(), acme, issued.GetToken()
}

// TestAPasswordAloneIsNoSignInWhereTheTenantAsksASecondFactor: a tenant at
// roster asks a second factor of everybody (`config.second_factor`), and
// somebody who keeps none proves half of a sign-in with a right password, as
// somebody who keeps one does: the rest is setting one up, on roster's own
// pages.
func TestAPasswordAloneIsNoSignInWhereTheTenantAsksASecondFactor(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	roster, addr, acme, key := keyring(t)
	s, err := Open(ctx, Config{Addr: addr, Insecure: true, Key: key}, "", slog.Default())
	x.NoError(err)
	t.Cleanup(func() { s.Close() })
	_, err = s.Verify(ctx, "kim", pw)
	x.NoError(err)

	_, err = roster.Ungated.Tenant().Patch(ctx, rstr.TenantPatchRequest_builder{
		Ref:              rstr.TenantRef_builder{Id: acme.Bytes()}.Build(),
		Config:           rstr.TenantConfig_builder{SecondFactor: true}.Build(),
		DateUpdatedForce: z.Ptr(true),
	}.Build())
	x.NoError(err)

	_, err = s.Verify(ctx, "kim", pw)
	x.ErrorIs(err, ErrSecondFactor)
	_, err = s.Verify(ctx, "kim", "not it")
	x.ErrorIs(err, ErrRefused)
}
