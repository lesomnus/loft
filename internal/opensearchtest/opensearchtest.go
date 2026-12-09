// Package opensearchtest is a cluster for a test to search on: the one
// PDTEST_OPENSEARCH names, the way PDTEST_POSTGRES names a database, or the
// test skipped when it names none.
//
//	PDTEST_OPENSEARCH=http://127.0.0.1:9200
//	PDTEST_OPENSEARCH=https://loft:secret@127.0.0.1:9200 PDTEST_OPENSEARCH_CA=root-ca.pem
//
// The cluster needs nori (`deploy/opensearch`); `scripts/opensearch.sh`
// starts one as CI does. The engine is payday's adapter, named as a
// deployment names it (`search.engine: opensearch`).
package opensearchtest

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/search"
	"github.com/lesomnus/payday/search/searchopensearch"
)

// Config is the search block of that cluster for one test: who it signs in
// as, the CA, and index names of the test's own -- `lofttest-<8 hex digits>`,
// which the role CI signs in with is narrowed to -- whose indexes are removed
// when it ends.
func Config(t testing.TB) config.SearchConfig {
	t.Helper()
	v := os.Getenv("PDTEST_OPENSEARCH")
	if v == "" {
		t.Skip("PDTEST_OPENSEARCH names no cluster to search on")
	}
	u, err := url.Parse(v)
	require.NoError(t, err)

	b := make([]byte, 4)
	_, _ = rand.Read(b)
	c := searchopensearch.Config{Index: "lofttest-" + hex.EncodeToString(b)}
	if p := os.Getenv("PDTEST_OPENSEARCH_CA"); p != "" {
		ca, err := os.ReadFile(p)
		require.NoError(t, err)
		c.CA = string(ca)
	}
	if u.User != nil {
		c.Username = u.User.Username()
		c.Password, _ = u.User.Password()
		u.User = nil
	}
	c.Addrs = []string{u.String()}

	t.Cleanup(func() {
		e, err := searchopensearch.New(c)
		if err != nil {
			t.Errorf("opensearch: %v", err)
			return
		}
		defer e.Close()
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		if err := e.RemoveIndexes(ctx); err != nil {
			t.Errorf("opensearch: remove the test's indexes: %v", err)
		}
	})

	options := map[string]any{"addrs": []any{c.Addrs[0]}, "index": c.Index}
	if c.Username != "" {
		options["username"] = c.Username
		options["password"] = c.Password
	}
	if c.CA != "" {
		options["ca"] = c.CA
	}
	return config.SearchConfig{Engine: searchopensearch.Name, Options: options}
}

// Made makes the index from the database, as payday's loop does before its
// first pass: what a test that searches begins with.
func Made(t testing.TB, ix *search.Indexer) {
	t.Helper()
	require.NotNil(t, ix, "a server built with an engine has its indexer")
	_, err := ix.Reindex(context.Background())
	require.NoError(t, err)
}
