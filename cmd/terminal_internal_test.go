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

	for says, with := range map[string]func(*AuthConfig){
		"auth.sso.issuer names none":                 func(c *AuthConfig) { c.Sso = sso.Config{} },
		"auth.terminal.client_id: the issuer has":    func(c *AuthConfig) { c.Terminal.ClientId = "" },
		"auth.terminal.client_id: is auth.sso":       func(c *AuthConfig) { c.Terminal.ClientId = "loft" },
		"auth.terminal.audience: a token has":        func(c *AuthConfig) { c.Terminal.Audience = "" },
		"auth.terminal.audience: is a client's":      func(c *AuthConfig) { c.Terminal.Audience = "loft" },
		"auth.terminal.audience: is a client's id":   func(c *AuthConfig) { c.Terminal.Audience = "loft-cli" },
		"auth.terminal.client_id: the issuer":        func(c *AuthConfig) { c.Terminal = TerminalConfig{Scopes: []string{"openid"}} },
		"auth.terminal.account: \"http://me.example": func(c *AuthConfig) { c.Terminal.Account = "http://me.example" },
		"auth.terminal.account: an account app":      func(c *AuthConfig) { c.Roster.Addr, c.Terminal.Account = "", "https://me.example" },
	} {
		_, err := at(with)
		x.ErrorContains(err, says)
	}
}
