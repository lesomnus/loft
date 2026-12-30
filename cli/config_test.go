package cli_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/cli"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/server/sso"
)

// TestAKeyThatNamedAFileIsRefusedWhereTheFileIsRead: a certificate or a CA
// is a value now, the PEM or `${file:…}` (payday's `tls` blocks, and Loft's
// own `auth.roster.ca`), and until launch no word is kept for an earlier
// build (CLAUDE.md, epoch 8). A file that still names one by its path is
// refused as it is read, by the key it wrote -- and the block a search engine
// was named in before payday's `search` (epoch 11) by the block's.
func TestAKeyThatNamedAFileIsRefusedWhereTheFileIsRead(t *testing.T) {
	for _, v := range []struct{ yaml, key string }{
		{"auth:\n  roster:\n    ca_file: /etc/loft/roster-ca.pem\n", "auth.roster.ca_file"},
		{"app:\n  search:\n    opensearch:\n      ca_file: /etc/loft/search-ca.pem\n", "app.search"},
		{"app:\n  billing:\n    levyan:\n      tls:\n        ca_file: /etc/loft/levyan-ca.pem\n", "app.billing.levyan.tls.ca_file"},
		{"server:\n  tls:\n    cert_file: /etc/loft/tls.crt\n", "server.tls.cert_file"},
	} {
		t.Run(v.key, func(t *testing.T) {
			p := filepath.Join(t.TempDir(), "loft.yaml")
			require.NoError(t, os.WriteFile(p, []byte(v.yaml), 0o600))
			c := cmd.Config{}
			err := cli.Cmd(&c).Run(t.Context(), []string{"--config", p, "config"})
			require.ErrorContains(t, err, v.key+": nothing reads this key")
		})
	}
}

// TestTheSearchBlockIsPaydays: `search` names the engine and what it is told
// (D93), as a deployment wrote it -- a password by reference, printed as the
// reference -- and what Loft adds, `every_word` and `force_refresh`, is never
// printed as if the file had said it.
func TestTheSearchBlockIsPaydays(t *testing.T) {
	x := require.New(t)
	t.Setenv("SEARCH_PASSWORD", "hunter2-hunter2")
	p := filepath.Join(t.TempDir(), "loft.yaml")
	x.NoError(os.WriteFile(p, []byte(`search:
  engine: opensearch
  options:
    addrs: ["https://search-0:9200"]
    index: loft
    username: loft
    password: ${env:SEARCH_PASSWORD}
`), 0o600))
	out := run(t, root(), "--config", p, "config")
	x.Contains(out, "engine: opensearch")
	x.Contains(out, "index: loft")
	x.Contains(out, "${env:SEARCH_PASSWORD}")
	x.NotContains(out, "hunter2", "the password itself is never printed")
	x.NotContains(out, "every_word", "what Loft adds is not the file's")
	x.NotContains(out, "force_refresh", "nor is what Loft adds unless the file says it")

	env := run(t, root(), "config", "env")
	x.Contains(env, "LOFT_SEARCH_ENGINE")
	x.Contains(env, "LOFT_SEARCH_OPTIONS")
}

// TestATerminalsClientIsTheDeploymentsToSay: `auth.sso.terminal` is read from
// the file and from the environment, as every block is.
func TestATerminalsClientIsTheDeploymentsToSay(t *testing.T) {
	x := require.New(t)
	p := filepath.Join(t.TempDir(), "loft.yaml")
	x.NoError(os.WriteFile(p, []byte(`auth:
  sso:
    issuer: https://id.example.com
    terminal:
      client_id: loft-cli
      audience: urn:example:loft:api
      scopes: [openid, offline, offline_access]
      untyped_access_token: true
`), 0o600))
	c := cmd.Config{}
	x.NoError(cli.Cmd(&c).Run(t.Context(), []string{"--config", p, "config"}))
	x.Equal(sso.Terminal{
		ClientId: "loft-cli", Audience: "urn:example:loft:api",
		Scopes: []string{"openid", "offline", "offline_access"}, UntypedAccessToken: true,
	}, c.Auth.Sso.Terminal)

	env := run(t, root(), "config", "env")
	for _, v := range []string{"CLIENT_ID", "AUDIENCE", "SCOPES", "UNTYPED_ACCESS_TOKEN"} {
		x.Contains(env, "LOFT_AUTH_SSO_TERMINAL_"+v)
	}
}
