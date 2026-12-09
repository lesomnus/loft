package cmd_test

import (
	"path/filepath"
	"testing"

	"github.com/lesomnus/payday/config"
	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/cmd"
)

func TestStateDirIsWhereTheSqliteFileIs(t *testing.T) {
	for dsn, want := range map[string]string{
		"file:data/loft.db?_pragma=foreign_keys(1)": "data",
		"file:/var/lib/loft/loft.db":                "/var/lib/loft",
		"data/loft.db":                              "data",
		"loft.db":                                   ".",
		"file::memory:?cache=shared":                "",
		":memory:":                                  "",
		"file:loft?mode=memory&cache=shared":        "",
		"":                                          "",
	} {
		c := cmd.Config{}
		c.Db.Driver, c.Db.Dsn = "sqlite3", dsn
		require.Equal(t, want, c.StateDir(), dsn)
	}

	c := cmd.Config{}
	c.Db.Driver, c.Db.Dsn = "pgx", "postgres://loft@localhost/loft"
	require.Empty(t, c.StateDir(), "a database that is not a file")
}

// TestSeveralProcessesSignWithOneKey: a deployment that names a lease or a
// broker crossing processes is several of them, and a download link one signed
// with a key it made up is refused by the next -- so it is told to name one.
func TestSeveralProcessesSignWithOneKey(t *testing.T) {
	for _, v := range []struct {
		lease, broker, key string
		says               []string
	}{
		{lease: "local", broker: "memory"},
		{lease: "local", broker: "none"},
		{lease: "postgres", broker: "memory", says: []string{"spin.lease: postgres"}},
		{lease: "none", broker: "memory", says: []string{"spin.lease: none"}},
		{lease: "local", broker: "postgres", says: []string{"watch.broker: postgres"}},
		{lease: "postgres", broker: "postgres", says: []string{"spin.lease: postgres", "watch.broker: postgres"}},
		{lease: "postgres", broker: "postgres", key: "one-key-everywhere"},
	} {
		c := cmd.Config{}
		c.Spin.Lease, c.Watch.Broker, c.App.SigningKey = v.lease, v.broker, v.key
		c.App.PublicUrl = "https://loft.example.com"

		err := c.Replicas()
		if len(v.says) == 0 {
			require.NoError(t, err, "%+v", v)
			continue
		}
		require.ErrorContains(t, err, "app.signing_key", "%+v", v)
		require.ErrorContains(t, err, "LOFT_APP_SIGNING_KEY", "%+v", v)
		for _, w := range v.says {
			require.ErrorContains(t, err, w, "%+v", v)
		}
	}
}

// TestADeploymentIsToldWhereItIs: several processes are a deployment, and one
// that names no `app.public_url` would answer as http://localhost:8080 --
// cookies without `Secure`, links and labels on an address nobody opens -- so
// it does not start. A checkout, one process on its own, is still that
// address by default.
func TestADeploymentIsToldWhereItIs(t *testing.T) {
	c := cmd.Config{}
	c.Spin.Lease, c.Watch.Broker, c.App.SigningKey = "local", "memory", ""
	require.NoError(t, c.Replicas(), "a checkout")

	c.Spin.Lease, c.Watch.Broker, c.App.SigningKey = "postgres", "postgres", "one-key-everywhere"
	err := c.Replicas()
	require.ErrorContains(t, err, "app.public_url")
	require.ErrorContains(t, err, "LOFT_APP_PUBLIC_URL")

	c.App.PublicUrl = "https://loft.example.com"
	require.NoError(t, c.Replicas())
}

// TestTheRosterInThisProcessIsSaidInProduction is the predicate `serve`
// warns by: roster in this process (`auth.roster.addr` empty) on the
// PostgreSQL driver, or behind an address that is not this machine's, is a
// deployment that looks like production, and says which it was. A checkout
// does not, and neither does anything with roster apart.
func TestTheRosterInThisProcessIsSaidInProduction(t *testing.T) {
	for _, v := range []struct {
		name   string
		driver string
		public string
		addr   string
		want   []string
	}{
		{name: "a checkout", driver: "sqlite3"},
		{name: "a checkout told its address", driver: "sqlite3", public: "http://localhost:8080"},
		{name: "a name under localhost", driver: "sqlite3", public: "https://loft.localhost"},
		{name: "a loopback address", driver: "sqlite3", public: "http://127.0.0.1:8080"},
		{name: "the loopback of v6", driver: "sqlite3", public: "http://[::1]:8080"},
		{name: "PostgreSQL", driver: "pgx", want: []string{"db.driver: pgx"}},
		{name: "a name people open", driver: "sqlite3", public: "https://assets.example.com",
			want: []string{"app.public_url: https://assets.example.com"}},
		{name: "both", driver: "pgx", public: "https://assets.example.com",
			want: []string{"db.driver: pgx", "app.public_url: https://assets.example.com"}},
		{name: "a roster apart", driver: "pgx", public: "https://assets.example.com", addr: "roster.example.com:443"},
	} {
		t.Run(v.name, func(t *testing.T) {
			c := cmd.Config{}
			c.Db.Driver = v.driver
			c.App.PublicUrl = v.public
			c.Auth.Roster.Addr = v.addr
			require.Equal(t, v.want, c.EmbeddedInProduction())
		})
	}
}

// TestLoftAsksTheEngineForEveryWord: Loft's searches find what has every word
// typed (D93), so it tells an OpenSearch engine so itself -- on a copy, the
// file left as it was written -- and refuses a deployment that says it.
func TestLoftAsksTheEngineForEveryWord(t *testing.T) {
	x := require.New(t)
	c := cmd.Config{}
	c.Search = config.SearchConfig{Engine: "opensearch", Options: map[string]any{"addrs": []any{"https://search-0:9200"}, "index": "loft"}}
	s, err := c.SearchEngine()
	x.NoError(err)
	x.Equal(true, s.Options["every_word"])
	x.NotContains(c.Search.Options, "every_word", "the deployment's own block is left as it was written")

	c.Search.Options["every_word"] = false
	_, err = c.SearchEngine()
	x.ErrorContains(err, "search.options: says every_word, which is Loft's to set")

	c = cmd.Config{}
	s, err = c.SearchEngine()
	x.NoError(err)
	x.Empty(s.Engine, "no engine is the database's search")
	x.NotContains(s.Options, "force_refresh", "nor is a database told to refresh")
	e, err := s.Build(t.Context())
	x.NoError(err)
	x.Nil(e)
}

// TestLoftRefreshesWhatACallWroteUnlessTheDeploymentSays: a person waits on a
// call that saves, so Loft has the engine refresh what a call wrote at once
// when the deployment does not say -- and leaves a block that says it, either
// way, as it is: how the cluster is loaded is the deployment's to say.
func TestLoftRefreshesWhatACallWroteUnlessTheDeploymentSays(t *testing.T) {
	x := require.New(t)
	c := cmd.Config{}
	c.Search = config.SearchConfig{Engine: "opensearch", Options: map[string]any{"addrs": []any{"https://search-0:9200"}, "index": "loft"}}
	s, err := c.SearchEngine()
	x.NoError(err)
	x.Equal(true, s.Options["force_refresh"])
	x.NotContains(c.Search.Options, "force_refresh", "the deployment's own block is left as it was written")

	for _, said := range []bool{false, true} {
		c.Search.Options["force_refresh"] = said
		s, err = c.SearchEngine()
		x.NoError(err)
		x.Equal(said, s.Options["force_refresh"])
	}
}

// TestASearchBlockTheEngineDoesNotReadIsRefused as the server starts: an
// option the engine does not know, a password in the address or said two
// ways, a password file that is not there, options with no engine to give
// them to.
func TestASearchBlockTheEngineDoesNotReadIsRefused(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "search_password")
	for _, v := range []struct {
		s    config.SearchConfig
		says string
	}{
		{config.SearchConfig{Engine: "opensearch", Options: map[string]any{"addrs": []any{"https://search-0:9200"}, "index": "loft", "no_such_option": true}}, "no_such_option"},
		{config.SearchConfig{Engine: "opensearch", Options: map[string]any{"addrs": []any{"https://search-0:9200"}, "index": "loft", "username": "loft",
			"password": "secret", "password_file": missing}}, "password and password_file"},
		{config.SearchConfig{Engine: "opensearch", Options: map[string]any{"addrs": []any{"https://search-0:9200"}, "index": "loft", "username": "loft",
			"password_file": missing}}, "password_file: "},
		{config.SearchConfig{Engine: "opensearch", Options: map[string]any{"addrs": []any{"https://loft:secret@search-0:9200"}, "index": "loft"}}, "username and password"},
		{config.SearchConfig{Options: map[string]any{"index": "loft"}}, "search.engine"},
		{config.SearchConfig{Engine: "elastic"}, "elastic"},
	} {
		c := cmd.Config{Search: v.s}
		s, err := c.SearchEngine()
		if err == nil {
			_, err = s.Build(t.Context())
		}
		require.ErrorContains(t, err, v.says, "%+v", v.s)
	}
}
