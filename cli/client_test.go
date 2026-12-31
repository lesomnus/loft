package cli_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/lesomnus/payday/auth/authoidc/oidctest"
	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdcmd"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/payday/pdtest"
	"github.com/lesomnus/payday/web"
	"github.com/lesomnus/xli"
	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/cli"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/loftest"
	"github.com/lesomnus/loft/server/sso"
)

// served is a deployment a terminal reaches the way a browser does: over the
// HTTP listener, the transcoder in front of the same gRPC server.
type served struct {
	t   *testing.T
	x   *require.Assertions
	c   cmd.Config
	s   *cmd.Server
	h   http.Handler
	url string
	// is is the issuer its terminals sign in at, for [served.signIn].
	is *oidctest.Issuer
}

func serve(t *testing.T) *served { return serveWith(t, nil) }

// serveWith is a deployment with one more say over its configuration.
func serveWith(t *testing.T, with func(*cmd.Config)) *served {
	t.Helper()
	x := require.New(t)
	ctx := context.Background()

	c := cmd.Config{}
	c.Db.Driver, c.Db.Dsn = pdtest.DB(t)
	c.Watch.Broker = "memory"
	c.App.Files = t.TempDir()
	c.Auth.Roster.Db.Driver, c.Auth.Roster.Db.Dsn = pdtest.DB(t)
	is := issuer(t, &c)
	if with != nil {
		with(&c)
	}
	c.Auth.Roster.Tenant = "acme"
	run(t, cli.NewCmdInit(&c), "--login", "owner", "--password", "owner1234")

	s, err := cmd.Build(ctx, c)
	x.NoError(err)
	t.Cleanup(func() { s.Close() })
	loftest.Member(t, s, "acme", "kim", "member", "kim-password")
	g, err := s.Grpc(ctx, c)
	x.NoError(err)
	h, err := web.New(config.ServerConfig{Http: config.HttpConfig{AllowWeb: true}}, g)
	x.NoError(err)
	s.Routes(h.ServeMux, c)
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)

	t.Setenv("LOFT_CLIENT_CONFIG", filepath.Join(t.TempDir(), "client.json"))
	t.Setenv("LOFT_TOKEN", "")
	return &served{t: t, x: x, c: c, s: s, h: h, url: srv.URL, is: is}
}

// issuer is where a deployment's people sign in, a terminal's among them
// (`auth.terminal`): its tokens typed as Hydra types them.
func issuer(t *testing.T, c *cmd.Config) *oidctest.Issuer {
	t.Helper()
	is := oidctest.New(t)
	is.Register(oidctest.Client{Id: "loft", Secret: "the-client-secret"})
	is.Register(oidctest.Client{Id: "loft-cli", Redirects: []string{"http://127.0.0.1/callback"}, Audiences: []string{"urn:example:loft:api"}})
	is.UntypedAccessToken(true)
	is.Lifetime(time.Hour)
	is.Interval(1)
	c.App.PublicUrl, c.App.AppUrl = "http://127.0.0.1:1", "http://127.0.0.1:1"
	c.Auth.Sso = sso.Config{Issuer: is.URL, ClientId: "loft", ClientSecret: "the-client-secret"}
	c.Auth.Terminal = cmd.TerminalConfig{ClientId: "loft-cli", Audience: "urn:example:loft:api"}
	return is
}

// who is somebody's identifier at roster, which is the issuer's `sub`.
func (s *served) who(login string) pdid.Id {
	s.t.Helper()
	p, err := s.s.Identity.Lookup(s.t.Context(), login)
	s.x.NoError(err)
	return p.Id
}

// signIn is a terminal signed in as somebody through the issuer, by a code
// they approve there (`loft auth login --device`), and what it said.
func (s *served) signIn(login string, args ...string) string {
	s.t.Helper()
	s.is.SignInAs(s.who(login).String())
	s.is.ApproveAfter(1)
	defer s.is.ApproveAfter(0)
	out, errs, err := ranAs(s.t, cli.NewCmdAuth(), append([]string{"login", "--url", s.url, "--device"}, args...)...)
	s.x.NoError(err, errs)
	return out
}

// ranAs is one command, run as a shell runs it: what it said on stdout and on
// stderr, and what it ended with.
func ranAs(t *testing.T, k *xli.Command, args ...string) (stdout, stderr string, err error) {
	t.Helper()
	out, errs := &syncBuffer{}, &syncBuffer{}
	k.Writer, k.ErrWriter = out, errs
	err = k.Run(t.Context(), args)
	return out.String(), errs.String(), err
}

// TestATerminalDoesWhatItsMemberDoes: signed in, it is that person through
// every operation the API has -- the entities' verbs, the domain's operations,
// any method by name -- and signed out, nobody.
func TestATerminalDoesWhatItsMemberDoes(t *testing.T) {
	s := serve(t)
	x := s.x
	x.Equal("signed in as owner, in @acme\n", s.signIn("owner"))

	out := run(t, root(), "asset", "add", "-o", "json", `{"name": "노트북", "tag": "NB-1"}`)
	x.Contains(out, "노트북")
	out = run(t, root(), "asset", "search", "-o", "json", `{"q": "노트"}`)
	x.Contains(out, "NB-1", "a domain operation, beside the verbs")
	out = run(t, root(), "call", "loft.AssetService.Search", `{"q": "NB-1"}`)
	x.Contains(out, "노트북", "any method by name")
	out = run(t, root(), "party", "me", "-o", "json")
	x.Contains(out, "owner")
	out = run(t, root(), "workspace", "get", "-o", "json", "@acme")
	x.Contains(out, `"alias": "acme"`, "a tenant is what a person calls a workspace")

	run(t, cli.NewCmdAuth(), "logout")
	err := fails(t, root(), "asset", "ls")
	x.ErrorContains(err, "not signed in: `loft auth login`")
	x.Equal(4, pdcmd.ExitCode(err), "as the server would have said it")
}

// TestATerminalNamesTheWorkspaceItsOwnerOwns (D58): what a workspace is
// called, said from the terminal as its settings say it (`tenant configure`,
// its owner's one door) -- and none of its own, and it is called by its
// address (D57, D89). Its owner's alone.
func TestATerminalNamesTheWorkspaceItsOwnerOwns(t *testing.T) {
	s := serve(t)
	x := s.x
	ctx := context.Background()
	s.signIn("owner")
	called := func() string {
		var me struct{ WorkspaceName string }
		out := run(t, root(), "party", "me", "-o", "json")
		x.NoError(json.Unmarshal([]byte(out), &me), out)
		return me.WorkspaceName
	}

	x.Contains(run(t, root(), "tenant", "configure", "@acme", `{"name": "연구실 장비"}`), "연구실 장비")
	x.Equal("연구실 장비", called())
	run(t, root(), "ws", "conf", "@acme", `{"name": ""}`)
	x.Equal("acme", called(), "called by its address")

	s.signIn("kim")
	x.ErrorContains(root().Run(ctx, []string{"tenant", "configure", "@acme", `{"name": "김의 장비"}`}), "PermissionDenied")
}

// TestATerminalIsHeldToWhatItsAccountMay: the policy the page is held to,
// and nothing wider.
func TestATerminalIsHeldToWhatItsAccountMay(t *testing.T) {
	s := serve(t)
	x := s.x
	s.signIn("kim")

	out := run(t, root(), "asset", "ls", "-o", "json")
	x.NotContains(out, "error")
	err := root().Run(context.Background(), []string{"asset", "add", `{"name": "x"}`})
	x.ErrorContains(err, "PermissionDenied")
}

// TestAWatchComesThroughTheBrowsersAddress: a server stream, which is what
// `watch` holds open, over the same listener as everything else.
func TestAWatchComesThroughTheBrowsersAddress(t *testing.T) {
	s := serve(t)
	x := s.x
	s.signIn("owner")

	id := func(out string) string {
		var v struct{ Id string }
		x.NoError(json.Unmarshal([]byte(out), &v), out)
		return v.Id
	}
	room := id(run(t, root(), "asset", "add", "-o", "json", `{"name": "회의실", "kind": "space"}`))
	printer := id(run(t, root(), "asset", "add", "-o", "json", `{"name": "프린터"}`))

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	buf := &syncBuffer{}
	k := root()
	k.Writer = buf
	done := make(chan error, 1)
	go func() { done <- k.Run(ctx, []string{"asset", "watch", "-o", "json", printer}) }()

	// Moved until the stream says so: nothing says when it has subscribed.
	deadline := time.After(15 * time.Second)
	for to := room; !strings.Contains(buf.String(), "프린터"); {
		select {
		case err := <-done:
			t.Fatalf("the stream ended: %v", err)
		case <-deadline:
			t.Fatalf("nothing came down the stream: %q", buf.String())
		case <-time.After(300 * time.Millisecond):
		}
		run(t, root(), "asset", "move", printer, `{"to": {"id": "`+to+`"}}`)
	}
	cancel()
	<-done
}

// syncBuffer is a buffer a command writes to while a test reads it.
type syncBuffer struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (s *syncBuffer) Write(p []byte) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.Write(p)
}

func (s *syncBuffer) String() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.String()
}
