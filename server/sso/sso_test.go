package sso_test

import (
	"testing"

	"github.com/lesomnus/payday/auth/authsession"
	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/server/sso"
)

// A configuration that cannot sign anybody in says so when it is read, and
// so does one that would carry a sign-in where it can be read or redirected
// on the way: an issuer, or this deployment's own address, over plain HTTP
// anywhere but a loopback address.
func TestAConfigurationThatCannotWorkIsRefused(t *testing.T) {
	x := require.New(t)
	sessions := authsession.New(authsession.NewMemStore())
	at := func(c sso.Config, origin string) error {
		_, err := sso.New(c, origin, true, sessions, nil, nil)
		return err
	}
	ok := sso.Config{Issuer: "https://id.example", ClientId: "loft", ClientSecret: "s"}
	x.NoError(at(ok, "https://loft.example"))

	c := ok
	c.ClientId = ""
	x.ErrorContains(at(c, "https://loft.example"), "client_id")
	c = ok
	c.ClientSecret = "env:LOFT_NO_SUCH_VARIABLE"
	x.ErrorContains(at(c, "https://loft.example"), "client_secret")
	c = ok
	c.Providers = []sso.Provider{{Label: "Google"}}
	x.ErrorContains(at(c, "https://loft.example"), "providers")
	x.Error(at(ok, "not a url"))
	x.Error(at(ok, "http://loft.example"), "this deployment over plain HTTP")
	x.Error(at(ok, "https://loft.example/somewhere"), "an address that is not an origin")
	c = ok
	c.Issuer = "http://id.example"
	x.Error(at(c, "https://loft.example"), "an issuer over plain HTTP")
	c.Issuer = "http://127.0.0.1:4444"
	x.NoError(at(c, "http://127.0.0.1:8080"), "a checkout's, on a loopback address")

	// And no issuer is a deployment with no single sign-on, not a mistake.
	x.NoError(at(sso.Config{}, ""))
}

// The client is registered with this redirect: payday's route, at the
// deployment's origin.
func TestTheRedirectIsTheDeploymentsOidcCallback(t *testing.T) {
	x := require.New(t)
	rp, err := sso.New(sso.Config{Issuer: "https://id.example", ClientId: "loft", ClientSecret: "s"}, "https://loft.example", true, authsession.New(authsession.NewMemStore()), nil, nil)
	x.NoError(err)
	x.Equal("https://loft.example/oidc/callback", rp.Redirect())
}
