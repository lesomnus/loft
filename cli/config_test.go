package cli_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/cli"
	"github.com/lesomnus/loft/cmd"
)

// TestAKeyThatNamedAFileIsRefusedWhereTheFileIsRead: a certificate or a CA
// is a value now, the PEM or `${file:…}` (payday's `tls` blocks, and Loft's
// own `auth.roster.ca` and `app.search.opensearch.ca`), and until launch no
// word is kept for an earlier build (CLAUDE.md, epoch 8). A file that still
// names one by its path is refused as it is read, by the key it wrote.
func TestAKeyThatNamedAFileIsRefusedWhereTheFileIsRead(t *testing.T) {
	for _, v := range []struct{ yaml, key string }{
		{"auth:\n  roster:\n    ca_file: /etc/loft/roster-ca.pem\n", "auth.roster.ca_file"},
		{"app:\n  search:\n    opensearch:\n      ca_file: /etc/loft/search-ca.pem\n", "app.search.opensearch.ca_file"},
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
