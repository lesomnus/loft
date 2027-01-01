package cli_test

import (
	"context"
	"encoding/json"
	"io"
	"io/fs"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdcmd"
	"github.com/lesomnus/payday/pdtest"
	"github.com/lesomnus/payday/web"
	"github.com/lesomnus/roster/rostertest"
	"github.com/stretchr/testify/require"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cli"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/loftest"
	"github.com/lesomnus/loft/server/policy"
)

func clientFile(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile(os.Getenv("LOFT_CLIENT_CONFIG"))
	require.NoError(t, err)
	return string(b)
}

// kept are the files beside the client's that hold a sign-in, each its owner's
// alone.
func kept(t *testing.T) []string {
	t.Helper()
	vs, err := filepath.Glob(os.Getenv("LOFT_CLIENT_CONFIG") + ".sign-ins/*")
	require.NoError(t, err)
	// What two of them wait on each other by stays, and holds nothing.
	vs = slices.DeleteFunc(vs, func(p string) bool { return strings.HasSuffix(p, ".lock") })
	for _, p := range vs {
		st, err := os.Stat(p)
		require.NoError(t, err)
		require.Equal(t, os.FileMode(0o600), st.Mode().Perm(), p)
	}
	return vs
}

// TestATerminalSignsInThroughTheIssuer: with nothing said but the deployment's
// address. The terminal is then that member for every command and for an
// assistant, on past the end of the access token it began with; and signing
// out ends it at the issuer, with the deployment not there to ask.
func TestATerminalSignsInThroughTheIssuer(t *testing.T) {
	s := serve(t)
	x := s.x
	srv := httptest.NewServer(s.h)
	t.Cleanup(srv.Close)
	s.url = srv.URL
	x.Equal("signed in as kim, in @acme\n", s.signIn("kim"))
	x.NotEmpty(kept(t))

	works := func() {
		t.Helper()
		x.Contains(run(t, cli.NewCmdAuth(), "status"), "the server knows it as kim, in @acme")
		x.Contains(run(t, root(), "asset", "ls", "-o", "json"), "items")
	}
	works()
	var me struct{ Login string }
	mcp := s.assistant()
	mcp.call("whoami", nil, &me)
	x.Equal("kim", me.Login)

	// Tokens of two seconds from here on: each is over by the next call.
	s.is.Lifetime(2 * time.Second)
	was := len(s.is.TokenRequests())
	s.signIn("kim")
	for range 2 {
		time.Sleep(2100 * time.Millisecond)
		works()
		mcp.call("whoami", nil, &me)
		x.Equal("kim", me.Login, "the assistant, without starting it again")
	}
	x.Greater(len(s.is.TokenRequests()), was+2)

	srv.Close()
	ended := len(s.is.Revocations())
	x.Equal("signed out\n", run(t, cli.NewCmdAuth(), "logout"))
	x.Greater(len(s.is.Revocations()), ended, "ended at the issuer")
	x.Empty(kept(t))
	_, _, err := ranAs(t, cli.NewCmdAuth(), "status")
	x.Equal(4, pdcmd.ExitCode(err), "%v", err)
}

// TestABrowserHereComesBackToTheTerminal: the other way through the issuer,
// with the browser on this machine.
func TestABrowserHereComesBackToTheTerminal(t *testing.T) {
	s := serve(t)
	x := s.x
	for _, v := range []string{"SSH_CONNECTION", "SSH_TTY"} {
		t.Setenv(v, "")
	}
	t.Setenv("DISPLAY", ":0")
	s.is.SignInAs(s.who("kim").String())

	k := cli.NewCmdAuth()
	out, errs := &syncBuffer{}, &syncBuffer{}
	k.Writer, k.ErrWriter = out, errs
	done := make(chan error, 1)
	go func() { done <- k.Run(context.Background(), []string{"login", "--url", s.url, "--no-browser"}) }()

	at := regexp.MustCompile(`http://\S+/authorize\S+`)
	x.Eventually(func() bool { return at.MatchString(errs.String()) }, 10*time.Second, 20*time.Millisecond)
	jar, err := cookiejar.New(nil)
	x.NoError(err)
	res, err := (&http.Client{Jar: jar}).Get(at.FindString(errs.String()))
	x.NoError(err)
	res.Body.Close()
	x.Equal(http.StatusOK, res.StatusCode)
	x.NoError(<-done)
	x.Equal("signed in as kim, in @acme\n", out.String())
}

// TestASignInInTwoRuns is `--no-wait` and `--wait`, for an agent: the second
// run needs told nothing the first was.
func TestASignInInTwoRuns(t *testing.T) {
	s := serve(t)
	x := s.x
	s.is.SignInAs(s.who("kim").String())

	out, errs, err := ranAs(t, cli.NewCmdAuth(), "login", "--url", s.url, "--no-wait", "--json")
	x.Contains([]int{0, 7}, pdcmd.ExitCode(err), "%v", err)
	var v struct{ Status, UserCode, Account string }
	x.NoError(json.Unmarshal([]byte(out), &v), out)
	x.Equal("pending", v.Status, errs)

	_, _, err = ranAs(t, cli.NewCmdAuth(), "login", "--wait", "1", "--json")
	x.Equal(7, pdcmd.ExitCode(err), "%v", err)

	x.True(s.is.Approve(v.UserCode))
	out, _, err = ranAs(t, cli.NewCmdAuth(), "login", "--wait", "20", "--json")
	x.NoError(err)
	x.NoError(json.Unmarshal([]byte(out), &v), out)
	x.Equal("signed_in", v.Status)
	x.Equal("kim, in @acme", v.Account)
	x.Contains(run(t, root(), "party", "me", "-o", "json"), "kim")
}

// TestEachConnectionHasASignInOfItsOwn: two at one address are two people, by
// names a file system that does not tell case would take for one.
func TestEachConnectionHasASignInOfItsOwn(t *testing.T) {
	s := serve(t)
	x := s.x
	as := func(name, login string) {
		run(t, cli.NewCmdAuth(), "add", "--url", s.url, name)
		s.is.SignInAs(s.who(login).String())
		s.is.ApproveAfter(1)
		_, errs, err := ranAs(t, root(), "--connection", name, "auth", "login", "--device")
		x.NoError(err, errs)
	}
	as("work", "owner")
	as("Work", "kim")
	x.Contains(run(t, root(), "--connection", "work", "auth", "status"), "owner")
	x.Contains(run(t, root(), "--connection", "Work", "auth", "status"), "kim")

	run(t, root(), "--connection", "work", "auth", "logout")
	x.ErrorContains(fails(t, root(), "--connection", "work", "asset", "ls"), "not signed in")
	x.Contains(run(t, root(), "auth", "status"), "kim")
}

// TestAnEndedMemberIsToldAndSignedInToNothing: the issuer signs them in, and
// the deployment refuses: the command exits as a refusal does, with what to do
// next, and leaves nothing behind -- here, or at the issuer.
func TestAnEndedMemberIsToldAndSignedInToNothing(t *testing.T) {
	s := serve(t)
	x := s.x
	kim := s.who("kim")
	_, err := s.s.Base.Holder().Erase(t.Context(), app.HolderRef_builder{Id: kim.Bytes()}.Build())
	x.NoError(err)

	s.is.SignInAs(kim.String())
	s.is.ApproveAfter(1)
	_, _, err = ranAs(t, cli.NewCmdAuth(), "login", "--url", s.url, "--device")
	x.ErrorContains(err, "your membership here was ended: sign in to Loft in a browser once, then sign the terminal in again")
	x.Equal(4, pdcmd.ExitCode(err))
	x.Empty(kept(t))
	x.NotEmpty(s.is.Revocations())
	_, err = os.Stat(os.Getenv("LOFT_CLIENT_CONFIG"))
	x.ErrorIs(err, fs.ErrNotExist, "no connection was kept")
}

// TestADeploymentThatNamesNowhereSignsNoTerminalIn, and says so, rather than
// answer the question with its page.
func TestADeploymentThatNamesNowhereSignsNoTerminalIn(t *testing.T) {
	s := serveWith(t, func(c *cmd.Config) {
		c.Auth.Terminal = cmd.TerminalConfig{}
		c.App.Web = t.TempDir()
		require.NoError(t, os.WriteFile(filepath.Join(c.App.Web, "index.html"), []byte("<!doctype html>"), 0o644))
	})
	_, _, err := ranAs(t, cli.NewCmdAuth(), "login", "--url", s.url, "--device")
	s.x.Equal(6, pdcmd.ExitCode(err), "%v", err)
	s.x.Empty(kept(t))
}

// TestAWatchOutlivesTheTokenItWasOpenedWith: the server ends a stream with its
// credential, and says why in a detail of the error, which has to come through
// this program's own reading of the protocol for `--retry` to open it again.
func TestAWatchOutlivesTheTokenItWasOpenedWith(t *testing.T) {
	s := serve(t)
	x := s.x
	s.is.Lifetime(7 * time.Second)
	s.signIn("owner")
	id := made(t, run(t, root(), "asset", "add", "-o", "json", `{"name": "노트북"}`))
	room := made(t, run(t, root(), "asset", "add", "-o", "json", `{"name": "회의실", "kind": "space"}`))

	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	k := root()
	out, errs := &syncBuffer{}, &syncBuffer{}
	k.Writer, k.ErrWriter = out, errs
	done := make(chan error, 1)
	go func() { done <- k.Run(ctx, []string{"asset", "watch", "--retry", "-o", "json", id}) }()
	x.Eventually(func() bool { return strings.Contains(errs.String(), "opening it again") }, 20*time.Second, 50*time.Millisecond, "%s", errs)
	x.NotContains(out.String(), room)
	// Moved until the stream says so: nothing says when it has subscribed.
	x.Eventually(func() bool {
		run(t, root(), "asset", "move", id, `{"to": {"id": "`+room+`"}}`)
		return strings.Contains(out.String(), room)
	}, 5*time.Second, 300*time.Millisecond, "nothing came down the stream it opened again")
	cancel()
	x.NoError(<-done)
}

// atRoster is a deployment beside a roster of its own, whose terminals sign in
// at roster's account app: Loft installed from the document it ships, with the
// key an operator gives it, and the account app as a deployment has it.
type atRoster struct {
	*served
	e *rostertest.External
}

func serveAtRoster(t *testing.T) *atRoster {
	t.Helper()
	x := require.New(t)
	e, key := external(t)
	e.Person(t, e.Acme, "owner")

	// At a deployment the account app has a name of the tenant's. Here it is a
	// port, and what stands in front of it says the name.
	a := e.Account(t)
	at, err := url.Parse(a.At)
	x.NoError(err)
	front := httptest.NewServer(&httputil.ReverseProxy{Transport: a.Http.Transport, Rewrite: func(r *httputil.ProxyRequest) { r.SetURL(at) }})
	t.Cleanup(front.Close)

	c := cmd.Config{}
	c.Db.Driver, c.Db.Dsn = pdtest.DB(t)
	c.Watch.Broker = "memory"
	c.App.Files = t.TempDir()
	c.Auth.Roster.Addr, c.Auth.Roster.Insecure, c.Auth.Roster.Key, c.Auth.Roster.Tenant = e.Addr, true, key, "acme"
	c.Auth.Terminal = cmd.TerminalConfig{Account: front.URL}
	run(t, cli.NewCmdInit(&c), "--login", "owner")

	s, err := cmd.Build(t.Context(), c)
	x.NoError(err)
	t.Cleanup(func() { s.Close() })
	loftest.Member(t, s, "acme", "kim", "member", "")
	g, err := s.Grpc(t.Context(), c)
	x.NoError(err)
	h, err := web.New(config.ServerConfig{Http: config.HttpConfig{AllowWeb: true}}, g)
	x.NoError(err)
	s.Routes(h.ServeMux, c)
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)

	t.Setenv("LOFT_CLIENT_CONFIG", filepath.Join(t.TempDir(), "client.json"))
	t.Setenv("LOFT_TOKEN", "")
	return &atRoster{served: &served{t: t, x: x, c: c, s: s, h: h, url: srv.URL}, e: e}
}

// login is `loft auth login` with a password, and nobody at the terminal.
func (s *atRoster) login(who string, args ...string) (string, error) {
	s.t.Helper()
	file := filepath.Join(s.t.TempDir(), "password")
	s.x.NoError(os.WriteFile(file, []byte(s.e.Password(s.t, s.who(who))+"\n"), 0o600))
	out, _, err := ranAs(s.t, cli.NewCmdAuth(), append([]string{"login", "--url", s.url, "--user", who, "--password-file", file}, args...)...)
	return out, err
}

// TestATerminalSignsInAtTheAccountApp: where the deployment has no issuer, a
// sign-in ends with a key of roster's, which is its person; signed out, the key
// is ended there.
func TestATerminalSignsInAtTheAccountApp(t *testing.T) {
	s := serveAtRoster(t)
	x := s.x
	out, err := s.login("owner")
	x.NoError(err)
	x.Equal("signed in as owner, in @acme\n", out)
	x.Contains(run(t, root(), "asset", "add", "-o", "json", `{"name": "노트북", "tag": "NB-1"}`), "NB-1")

	out = run(t, cli.NewCmdAuth(), "status", "--json")
	var v struct{ Status, Source, Account string }
	x.NoError(json.Unmarshal([]byte(out), &v), out)
	x.Equal("signed_in key owner, in @acme", v.Status+" "+v.Source+" "+v.Account)

	x.Equal("signed out\n", run(t, cli.NewCmdAuth(), "logout"))
	x.Empty(kept(t))
	x.ErrorContains(fails(t, root(), "asset", "ls"), "not signed in")
}

// An issuer alone cannot make a narrowed key. Asking for read must
// never fall back to a broader issuer sign-in.
func TestTheReadSetNeedsTheAccountApp(t *testing.T) {
	s := serve(t)
	_, _, err := ranAs(t, cli.NewCmdAuth(), "login", "--url", s.url, "--allow", "read", "--no-wait")
	s.x.Equal(6, pdcmd.ExitCode(err), "%v", err)
	s.x.Empty(kept(t))
}

// TestATerminalMayBeNarrowed to some methods (D33): the key it ends with may
// call them and nothing else, whatever its member may do, and an assistant on
// it is told so before anything is put to the person.
func TestATerminalMayBeNarrowed(t *testing.T) {
	s := serveAtRoster(t)
	x := s.x
	_, err := s.login("owner")
	x.NoError(err)
	run(t, root(), "asset", "add", `{"name": "노트북", "tag": "NB-1"}`)
	run(t, root(), "asset", "add", `{"name": "회의실", "kind": "space", "tag": "R-4"}`)

	allow := []string{
		app.AssetService_List_FullMethodName, app.AssetService_Search_FullMethodName, app.AssetService_Get_FullMethodName,
		app.PartyService_Me_FullMethodName, app.PartyService_List_FullMethodName,
	}
	args := []string{}
	for _, v := range allow {
		args = append(args, "--allow", v)
	}
	out, err := s.login("owner", args...)
	x.NoError(err)
	x.Equal("signed in as owner, in @acme\n", out)
	x.Contains(run(t, cli.NewCmdAuth(), "status"), "it may call /loft.AssetService/List, ")

	x.Contains(run(t, root(), "asset", "ls", "-o", "json"), "NB-1", "a read")
	err = fails(t, root(), "asset", "add", `{"name": "x"}`)
	x.ErrorContains(err, "PermissionDenied")
	x.Equal(4, pdcmd.ExitCode(err), "though the owner may")
	x.Error(fails(t, root(), "--reason", "몰래", "asset", "export"), "no data out")

	a := s.assistant()
	var me struct {
		Login string
		Allow []string
	}
	a.call("whoami", nil, &me)
	x.Equal("owner", me.Login)
	x.Equal(allow, me.Allow)
	x.Contains(a.refused("plan_asset", map[string]any{"action": "move", "asset": "NB-1", "to": "R-4"}), "may not call /loft.AssetService/Move")

	// One that may not ask who it is, is signed in all the same.
	out, err = s.login("owner", "--allow", app.AssetService_List_FullMethodName)
	x.NoError(err)
	x.Contains(out, "signed in\n")
	x.Contains(run(t, root(), "asset", "ls", "-o", "json"), "NB-1")
}

// TestATerminalMayBeNarrowedToWhatReads (`--allow read`): a set the command
// line writes out in full, which whoever works here may ask for, and which is
// refused whole to somebody whose role is short of one of its methods.
func TestATerminalMayBeNarrowedToWhatReads(t *testing.T) {
	s := serveAtRoster(t)
	x := s.x
	_, err := s.login("owner")
	x.NoError(err)
	run(t, root(), "asset", "add", `{"name": "노트북", "tag": "NB-1"}`)

	for _, who := range []string{"owner", "kim"} {
		out, err := s.login(who, "--allow", "read")
		x.NoError(err, who)
		x.Equal("signed in as "+who+", in @acme\n", out)
		x.Contains(run(t, root(), "asset", "ls", "-o", "json"), "NB-1")
		x.Contains(run(t, root(), "asset", "search", "-o", "json", `{"q": "노트북"}`), "NB-1")
		err = fails(t, root(), "work-order", "add", `{}`)
		x.ErrorContains(err, "PermissionDenied", "a member's to add, and no read")
	}
	var me struct{ Allow []string }
	s.assistant().call("whoami", nil, &me)
	x.Equal(policy.Reads(), me.Allow)

	// More beside it, by name.
	_, err = s.login("owner", "--allow", "read", "--allow", app.AuditService_Recent_FullMethodName)
	x.NoError(err)
	run(t, root(), "audit", "recent", `{}`)
	_, err = s.login("kim", "--allow", "read", "--allow", app.AuditService_Recent_FullMethodName)
	x.Equal(4, pdcmd.ExitCode(err), "%v", err)

	// Short of one read, they are signed in to none of them.
	lee := s.e.Person(t, s.e.Acme, "lee")
	few := slices.DeleteFunc(policy.Reads(), func(m string) bool { return m == app.AssetService_Search_FullMethodName })
	s.e.Bind(t, s.e.Role(t, "few", few...), lee, nil)
	_, err = s.login("lee", "--allow", "read")
	x.Equal(4, pdcmd.ExitCode(err), "%v", err)
	_, err = s.login("lee", "--allow", app.AssetService_List_FullMethodName)
	x.NoError(err)

	for _, no := range []string{"write", "Read", "loft.AssetService/Get"} {
		_, err = s.login("owner", "--allow", no)
		x.Equal(2, pdcmd.ExitCode(err), "%s: %v", no, err)
		x.ErrorContains(err, "--allow", no)
	}
}

// TestAScriptsKey is one its person made at roster for Loft: in LOFT_TOKEN, over
// whoever is signed in here and with no connection at all, or kept
// (`loft auth login --with-token`).
func TestAScriptsKey(t *testing.T) {
	s := serveAtRoster(t)
	x := s.x
	_, err := s.login("owner")
	x.NoError(err)
	key := s.e.KeyFor(t, s.who("kim"), app.PartyService_Me_FullMethodName, app.AssetService_List_FullMethodName)

	t.Setenv("LOFT_TOKEN", key)
	out := run(t, cli.NewCmdAuth(), "status")
	x.Contains(out, "signed in with the token in LOFT_TOKEN")
	x.Contains(out, "kim, in @acme")
	x.NotContains(out, key)
	x.Contains(run(t, root(), "party", "me", "-o", "json"), "kim")
	_, err = s.login("owner")
	x.ErrorContains(err, "unset it to sign in")
	x.Equal(2, pdcmd.ExitCode(err))
	x.Contains(run(t, cli.NewCmdAuth(), "logout"), "LOFT_TOKEN is still set")

	conf := os.Getenv("LOFT_CLIENT_CONFIG")
	t.Setenv("LOFT_CLIENT_CONFIG", filepath.Join(t.TempDir(), "client.json"))
	x.Contains(run(t, root(), "--url", s.url, "party", "me", "-o", "json"), "kim", "with no connection kept")
	_, err = os.Stat(os.Getenv("LOFT_CLIENT_CONFIG"))
	x.ErrorIs(err, fs.ErrNotExist)
	x.ErrorContains(fails(t, root(), "--url", "http://loft.example", "asset", "ls"), "https")
	t.Setenv("LOFT_TOKEN", "rt_nobodys")
	err = fails(t, root(), "--url", s.url, "asset", "ls")
	x.Equal(4, pdcmd.ExitCode(err), "%v", err)

	// Kept, for a machine of its own.
	t.Setenv("LOFT_CLIENT_CONFIG", conf)
	t.Setenv("LOFT_TOKEN", "")
	k := cli.NewCmdAuth()
	k.Writer, k.ErrWriter, k.ReadCloser = &syncBuffer{}, &syncBuffer{}, io.NopCloser(strings.NewReader(key+"\n"))
	x.NoError(k.Run(t.Context(), []string{"login", "--url", s.url, "--with-token"}))
	x.Contains(run(t, cli.NewCmdAuth(), "status"), "kim, in @acme")
	x.NotContains(clientFile(t), key)
}
