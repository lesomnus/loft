package cmd

import (
	"bytes"
	"encoding/json"
	"net/url"
	"os"
	"slices"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/server/sso"
)

// TestTheClientAnOperatorRegistersSignsATerminalIn: `deploy/roster/cli.json`,
// what an operator registers at the issuer for `loft auth login` (D98), holds
// what each way through the issuer needs of it, and its names are what
// `auth.terminal` in the examples says and [AuthConfig.way] takes.
func TestTheClientAnOperatorRegistersSignsATerminalIn(t *testing.T) {
	x := require.New(t)
	b, err := os.ReadFile("../deploy/roster/cli.json")
	x.NoError(err)
	c := struct {
		Id        string   `json:"client_id"`
		Name      string   `json:"client_name"`
		Auth      string   `json:"token_endpoint_auth_method"`
		Grants    []string `json:"grant_types"`
		Responses []string `json:"response_types"`
		Scope     string   `json:"scope"`
		Audience  []string `json:"audience"`
		Redirects []string `json:"redirect_uris"`
	}{}
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields() // a secret among them
	x.NoError(d.Decode(&c))

	x.Equal("none", c.Auth, "a program on somebody's machine keeps no secret")
	x.ElementsMatch([]string{"authorization_code", "urn:ietf:params:oauth:grant-type:device_code", "refresh_token"}, c.Grants)
	x.Equal([]string{"code"}, c.Responses)
	// Both words for a refresh: the standard's, which the command line asks for
	// where `auth.terminal.scopes` says none, and Hydra's.
	x.ElementsMatch([]string{"openid", "offline", "offline_access"}, strings.Fields(c.Scope))

	x.Subset(c.Redirects, []string{"http://127.0.0.1/callback", "http://[::1]/callback"})
	hosts := slices.DeleteFunc(slices.Clone(c.Redirects), func(v string) bool { return strings.HasPrefix(v, "http://") })
	x.Len(hosts, 1, "the one that says which tenant's it is")
	u, err := url.Parse(hosts[0])
	x.NoError(err)
	x.Equal("https", u.Scheme)

	x.Len(c.Audience, 1)
	at := AuthConfig{
		Sso:      sso.Config{Issuer: "https://id.example.com", ClientId: "loft", ClientSecret: "s"},
		Terminal: TerminalConfig{ClientId: c.Id, Audience: c.Audience[0]},
	}
	_, err = at.way()
	x.NoError(err)

	for _, p := range []string{"../loft.yaml", "../deploy/k8s/config.yaml", "../docs/dev/identity.md"} {
		b, err := os.ReadFile(p)
		x.NoError(err)
		x.Contains(string(b), "client_id: "+c.Id, p)
		x.Contains(string(b), "audience: "+c.Audience[0], p)
	}
}
