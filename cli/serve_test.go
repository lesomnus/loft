package cli_test

import (
	"context"
	"io"
	"net"
	"net/http"
	"testing"
	"time"

	"github.com/lesomnus/payday/pdtest"
	"github.com/lesomnus/roster/rstr"
	"github.com/lesomnus/roster/terminal"
	"github.com/lesomnus/z"
	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/cli"
	"github.com/lesomnus/loft/cmd"
)

// TestServeIsToldWhichProcessRunsTheLoops: `spin.lease` is named rather than
// defaulted, as `watch.broker` is -- the default would run every sweep in every
// process -- and `serve` refuses before it builds anything when it is not.
func TestServeIsToldWhichProcessRunsTheLoops(t *testing.T) {
	x := require.New(t)

	c := cmd.Config{}
	c.Db.Driver, c.Db.Dsn = pdtest.DB(t)
	c.Watch.Broker = "memory"
	c.App.Files = t.TempDir()
	c.Auth.Roster.Db.Driver, c.Auth.Roster.Db.Dsn = pdtest.DB(t)

	err := cli.NewCmdServe(&c).Run(t.Context(), nil)
	x.ErrorContains(err, "spin.lease")
	x.ErrorContains(err, "one replica", "and why")
}

// TestServeRefusesSeveralProcessesWithAKeyEach: a process that runs none of the
// loops says there are others, and a download link it signs with a key of its
// own is refused by them -- `serve` says so before it builds anything.
func TestServeRefusesSeveralProcessesWithAKeyEach(t *testing.T) {
	x := require.New(t)

	c := cmd.Config{}
	c.Db.Driver, c.Db.Dsn = pdtest.DB(t)
	c.Watch.Broker = "memory"
	c.Spin.Lease = "none"
	c.App.Files = t.TempDir()
	c.Auth.Roster.Db.Driver, c.Auth.Roster.Db.Dsn = pdtest.DB(t)

	err := cli.NewCmdServe(&c).Run(t.Context(), nil)
	x.ErrorContains(err, "app.signing_key")
	x.ErrorContains(err, "spin.lease: none")
}

// TestServeTakesNoPasswordAnywhere: `auth.sso_only` beside roster's account app
// is served where the tenant takes no password there either, which roster says
// as Loft starts, and refused where it does. A roster that cannot be asked is
// served over, as one that cannot be asked the workspace's address is.
func TestServeTakesNoPasswordAnywhere(t *testing.T) {
	const me = "https://me.example"
	x := require.New(t)
	e, key := external(t)
	e.Person(t, e.Acme, "owner")
	passwords := func(yes *bool) {
		t.Helper()
		_, err := e.Server.Ungated.Tenant().Patch(t.Context(), rstr.TenantPatchRequest_builder{
			Ref:              rstr.TenantRef_builder{Id: e.Acme.Bytes()}.Build(),
			Config:           rstr.TenantConfig_builder{Password: yes}.Build(),
			DateUpdatedForce: z.Ptr(true),
		}.Build())
		x.NoError(err)
	}

	c := cmd.Config{}
	c.Db.Driver, c.Db.Dsn = pdtest.DB(t)
	c.Watch.Broker, c.Spin.Lease = "memory", "local"
	c.App.Files = t.TempDir()
	c.Auth.Roster.Addr, c.Auth.Roster.Insecure, c.Auth.Roster.Key, c.Auth.Roster.Tenant = e.Addr, true, key, "acme"
	run(t, cli.NewCmdInit(&c), "--login", "owner")
	issuer(t, &c)
	c.Auth.SsoOnly, c.Auth.Terminal = true, cmd.TerminalConfig{Account: me}

	// served is what the server says of a terminal once it is up, or what it
	// ended with instead.
	served := func(c cmd.Config) (string, error) {
		t.Helper()
		l, err := net.Listen("tcp", "127.0.0.1:0")
		x.NoError(err)
		c.Server.Addr, c.Server.Http.Addr = "127.0.0.1:0", l.Addr().String()
		x.NoError(l.Close())
		ctx, stop := context.WithTimeout(t.Context(), time.Minute)
		defer stop()
		done := make(chan error, 1)
		go func() { done <- cli.NewCmdServe(&c).Run(ctx, nil) }()
		for {
			select {
			case err := <-done:
				return "", err
			case <-time.After(20 * time.Millisecond):
			}
			res, err := http.Get("http://" + c.Server.Http.Addr + terminal.WayPath)
			if err != nil {
				continue
			}
			b, err := io.ReadAll(res.Body)
			res.Body.Close()
			x.NoError(err)
			stop()
			<-done
			return string(b), nil
		}
	}

	for _, yes := range []*bool{nil, z.Ptr(true)} {
		passwords(yes)
		_, err := served(c)
		x.ErrorContains(err, "auth.terminal.account: auth.sso_only")
		x.ErrorContains(err, "config.password: false")
		x.ErrorContains(err, "leave auth.terminal.account out")
	}
	// Neither alone has anything to ask.
	without := c
	without.Auth.SsoOnly = false
	v, err := served(without)
	x.NoError(err)
	x.JSONEq(`{"account":"`+me+`","app":"loft"}`, v)
	without = c
	without.Auth.Terminal = cmd.TerminalConfig{ClientId: "loft-cli", Audience: "urn:example:loft:api"}
	v, err = served(without)
	x.NoError(err)
	x.NotContains(v, "account")

	passwords(z.Ptr(false))
	v, err = served(c)
	x.NoError(err)
	x.JSONEq(`{"account":"`+me+`","app":"loft"}`, v)

	passwords(nil)
	c.Auth.Roster.Addr = "127.0.0.1:1"
	v, err = served(c)
	x.NoError(err, "a roster that is not there")
	x.JSONEq(`{"account":"`+me+`","app":"loft"}`, v)
}
