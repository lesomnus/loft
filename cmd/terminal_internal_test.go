package cmd

import (
	"testing"

	"github.com/lesomnus/roster/terminal"
	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/server/sso"
)

// TestATerminalsBlockThatCannotWorkIsRefused: one that could sign nobody in, or
// that would take a token it should not, is refused as it is read -- half of one
// among them, which read as none would leave a deployment wondering why nobody
// signs in.
func TestATerminalsBlockThatCannotWorkIsRefused(t *testing.T) {
	x := require.New(t)
	at := func(with func(*AuthConfig)) (terminal.Way, error) {
		c := AuthConfig{
			Sso:      sso.Config{Issuer: "https://id.example", ClientId: "loft", ClientSecret: "s"},
			Terminal: TerminalConfig{ClientId: "loft-cli", Audience: "urn:example:loft:api"},
		}
		c.Roster.Addr = "roster.example:443"
		with(&c)
		return c.way()
	}
	w, err := at(func(c *AuthConfig) {})
	x.NoError(err)
	x.Equal(terminal.Way{Issuer: "https://id.example", ClientId: "loft-cli", Audience: "urn:example:loft:api"}, w)
	w, err = at(func(c *AuthConfig) { c.Terminal = TerminalConfig{} })
	x.NoError(err)
	x.Equal(terminal.Way{}, w, "an issuer the page signs in through is nothing a terminal is told of")
	w, err = at(func(c *AuthConfig) {
		*c = AuthConfig{Roster: c.Roster, Terminal: TerminalConfig{Account: "https://me.example"}}
	})
	x.NoError(err)
	x.Equal(terminal.Way{Account: "https://me.example", App: "loft"}, w, "with no issuer")
	w, err = at(func(c *AuthConfig) { c.Terminal.Account = "https://me.example" })
	x.NoError(err)
	x.Equal("https://id.example", w.Issuer)
	x.Equal("https://me.example", w.Account, "and beside one")
	// With no password taken, the issuer is a terminal's way in, or it has
	// none, or the account app: whether that takes a password is roster's to
	// say, and asked as the server starts ([Server.CheckPasswords]).
	w, err = at(func(c *AuthConfig) { c.SsoOnly = true })
	x.NoError(err)
	x.Equal(terminal.Way{Issuer: "https://id.example", ClientId: "loft-cli", Audience: "urn:example:loft:api"}, w)
	w, err = at(func(c *AuthConfig) { c.SsoOnly, c.Terminal = true, TerminalConfig{} })
	x.NoError(err)
	x.Equal(terminal.Way{}, w)
	w, err = at(func(c *AuthConfig) { c.SsoOnly, c.Terminal = true, TerminalConfig{Account: "https://me.example"} })
	x.NoError(err)
	x.Equal("https://me.example", w.Account)

	for _, tc := range []struct {
		says string
		with func(*AuthConfig)
	}{
		{"issuer, client_id and audience", func(c *AuthConfig) { c.Sso = sso.Config{} }},
		{"issuer, client_id and audience", func(c *AuthConfig) { c.Terminal.ClientId = "" }},
		{"issuer, client_id and audience", func(c *AuthConfig) { c.Terminal.Audience = "" }},
		{"issuer, client_id and audience", func(c *AuthConfig) { c.Terminal = TerminalConfig{Scopes: []string{"openid"}} }},
		{"other OAuth client IDs", func(c *AuthConfig) { c.Terminal.ClientId = c.Sso.ClientId }},
		{"other OAuth client IDs", func(c *AuthConfig) { c.Terminal.Audience = c.Sso.ClientId }},
		{"distinct identifiers", func(c *AuthConfig) { c.Terminal.Audience = c.Terminal.ClientId }},
		{"without whitespace", func(c *AuthConfig) { c.Terminal.ClientId = "loft cli" }},
		{"a single OAuth scope", func(c *AuthConfig) { c.Terminal.Scopes = []string{"openid offline_access"} }},
		{"issuer must be an HTTPS address", func(c *AuthConfig) { c.Sso.Issuer = "https://id.example/#config" }},
		{"account must be an HTTPS address", func(c *AuthConfig) { c.Terminal.Account = "http://me.example" }},
		{"account must be an HTTPS address", func(c *AuthConfig) { c.Terminal.Account = "https://me.example/?next=other" }},
		{"account: an account app", func(c *AuthConfig) { c.Roster.Addr, c.Terminal.Account = "", "https://me.example" }},
	} {
		got, err := at(tc.with)
		x.ErrorContains(err, "auth.terminal")
		x.ErrorContains(err, tc.says)
		x.Equal(terminal.Way{}, got)
	}
}
