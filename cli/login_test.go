package cli_test

import (
	"context"
	"encoding/json"
	"io/fs"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/lesomnus/payday/auth/authoidc"
	"github.com/lesomnus/payday/auth/authoidc/oidctest"
	"github.com/lesomnus/payday/pdcmd"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/xli"
	"github.com/stretchr/testify/require"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cli"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/ent/clilogin"
	"github.com/lesomnus/loft/server/sso"
)

// issued is a deployment whose terminals sign in through an issuer
// (`auth.sso.terminal`).
type issued struct {
	*served
	is *oidctest.Issuer
}

func serveIssued(t *testing.T) *issued {
	t.Helper()
	is := oidctest.New(t)
	is.Register(oidctest.Client{Id: "loft", Secret: "the-client-secret"})
	is.Register(oidctest.Client{Id: "loft-cli", Redirects: []string{"http://127.0.0.1/callback"}, Audiences: []string{"urn:example:loft:api"}})
	is.UntypedAccessToken(true)
	is.Lifetime(time.Hour)
	s := serveWith(t, func(c *cmd.Config) {
		c.App.PublicUrl, c.App.AppUrl = "http://127.0.0.1:1", "http://127.0.0.1:1"
		c.Auth.Sso = sso.Config{
			Issuer: is.URL, ClientId: "loft", ClientSecret: "the-client-secret",
			Terminal: sso.Terminal{ClientId: "loft-cli", Audience: "urn:example:loft:api", UntypedAccessToken: true},
		}
	})
	return &issued{served: s, is: is}
}

// who is somebody's identifier at roster, which is the issuer's `sub`.
func (s *issued) who(login string) pdid.Id {
	s.t.Helper()
	p, err := s.s.Identity.Lookup(s.t.Context(), login)
	s.x.NoError(err)
	return p.Id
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

// signIn is a terminal signed in as somebody through the issuer, by a code
// they approve there.
func (s *issued) signIn(login string, args ...string) string {
	s.t.Helper()
	s.is.SignInAs(s.who(login).String())
	s.is.ApproveAfter(1)
	defer s.is.ApproveAfter(0)
	out, errs, err := ranAs(s.t, cli.NewCmdAuth(), append([]string{"login", "--url", s.url, "--device"}, args...)...)
	s.x.NoError(err, errs)
	return out
}

func clientFile(t *testing.T) string {
	t.Helper()
	b, err := os.ReadFile(os.Getenv("LOFT_CLIENT_CONFIG"))
	require.NoError(t, err)
	return string(b)
}

// logins are the login files kept beside the client's, by what they hold.
func logins(t *testing.T) (refresh []string) {
	t.Helper()
	err := filepath.WalkDir(os.Getenv("LOFT_CLIENT_CONFIG")+".logins", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(p, ".json") {
			return err
		}
		st, err := os.Stat(p)
		require.NoError(t, err)
		require.Equal(t, os.FileMode(0o600), st.Mode().Perm(), p)
		b, err := os.ReadFile(p)
		require.NoError(t, err)
		var v struct {
			RefreshToken string `json:"refresh_token"`
		}
		require.NoError(t, json.Unmarshal(b, &v))
		if v.RefreshToken != "" {
			refresh = append(refresh, v.RefreshToken)
		}
		return nil
	})
	if err != nil {
		require.ErrorIs(t, err, fs.ErrNotExist)
	}
	return refresh
}

// TestATerminalSignsInThroughTheIssuer: with nothing said but the deployment's
// address. The terminal is then that member for every command and for an
// assistant, on past the end of the access token it began with; and signing
// out ends it at the issuer, with the deployment not there to ask.
func TestATerminalSignsInThroughTheIssuer(t *testing.T) {
	s := serveIssued(t)
	x := s.x
	x.Equal("signed in as kim, in @acme\n", s.signIn("kim"))

	n, err := s.s.Ent.CliLogin.Query().Count(t.Context())
	x.NoError(err)
	x.Zero(n, "nobody was asked to approve it at the app")
	kept := logins(t)
	x.Len(kept, 1)
	x.NotContains(clientFile(t), kept[0], "the login is in a file of its own")

	works := func() {
		t.Helper()
		out := run(t, cli.NewCmdAuth(), "whoami")
		x.Contains(out, "kim")
		x.Contains(out, "in @acme")
		x.Contains(out, "signed in through "+s.is.URL)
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

	live := logins(t)[0]
	x.True(s.is.Live(live))
	out := run(t, cli.NewCmdAuth(), "logout")
	x.Equal("signed out\n", out)
	x.True(s.is.Revoked(live), "ended at the issuer")
	x.Empty(logins(t))
	x.Equal("none: `loft auth login`\n", run(t, cli.NewCmdAuth(), "list"))
	_, _, err = ranAs(t, cli.NewCmdAuth(), "whoami")
	x.Equal(4, pdcmd.ExitCode(err), "%v", err)
}

// TestSigningOutAsksNothingOfTheDeployment: what it answered of its issuer is
// kept, so one that is down does not leave a login good at the issuer.
func TestSigningOutAsksNothingOfTheDeployment(t *testing.T) {
	s := serveIssued(t)
	x := s.x
	srv := httptest.NewServer(s.h)
	s.url = srv.URL
	s.signIn("kim")
	live := logins(t)[0]
	srv.Close()

	x.Equal("signed out\n", run(t, cli.NewCmdAuth(), "logout"))
	x.True(s.is.Revoked(live))
	x.Empty(logins(t))
}

// TestABrowserHereComesBackToTheTerminal: the other way through the issuer,
// with the browser on this machine.
func TestABrowserHereComesBackToTheTerminal(t *testing.T) {
	s := serveIssued(t)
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
// run needs told nothing the first was, and nothing changes which connection
// commands use until somebody is signed in.
func TestASignInInTwoRuns(t *testing.T) {
	s := serveIssued(t)
	x := s.x
	s.signIn("owner", "--name", "first")
	s.is.SignInAs(s.who("kim").String())

	out, errs, err := ranAs(t, cli.NewCmdAuth(), "login", "--url", s.url, "--name", "second", "--no-wait", "--json")
	x.NoError(err)
	var v struct{ Status, UserCode, Account string }
	x.NoError(json.Unmarshal([]byte(out), &v), out)
	x.Equal("pending", v.Status)
	x.Contains(errs, v.UserCode)
	x.Contains(run(t, cli.NewCmdAuth(), "whoami"), "owner")

	out, _, err = ranAs(t, cli.NewCmdAuth(), "login", "--wait", "1", "--json")
	x.Equal(7, pdcmd.ExitCode(err), "%v", err)
	x.Contains(out, `"pending"`)
	x.Contains(run(t, cli.NewCmdAuth(), "whoami"), "owner")

	x.True(s.is.Approve(v.UserCode))
	out, _, err = ranAs(t, cli.NewCmdAuth(), "login", "--wait", "20", "--json")
	x.NoError(err)
	x.NoError(json.Unmarshal([]byte(out), &v), out)
	x.Equal("signed_in", v.Status)
	x.Equal("kim, in @acme", v.Account)
	x.Contains(run(t, cli.NewCmdAuth(), "whoami"), "kim")
	x.Contains(run(t, cli.NewCmdAuth(), "list"), "* second")
	x.NotContains(clientFile(t), "begun")
}

// TestEachConnectionHasALoginOfItsOwn: two at one issuer, as its one client,
// are two people.
func TestEachConnectionHasALoginOfItsOwn(t *testing.T) {
	s := serveIssued(t)
	x := s.x
	s.signIn("owner", "--name", "work")
	s.signIn("kim", "--name", "Work")
	x.Len(logins(t), 2)
	x.Contains(run(t, root(), "--connection", "work", "auth", "whoami"), "owner")
	x.Contains(run(t, root(), "--connection", "Work", "auth", "whoami"), "kim")

	run(t, cli.NewCmdAuth(), "logout", "work")
	x.Len(logins(t), 1)
	x.Contains(run(t, cli.NewCmdAuth(), "whoami"), "kim")
}

// TestANarrowedTerminalIsApprovedInTheApp: `--allow`, where there is an issuer
// too, since nothing narrows the issuer's token. And it takes the place of a
// sign-in through the issuer by the same name, and gives way to one: neither
// leaves the other good for whoever finds it.
func TestANarrowedTerminalIsApprovedInTheApp(t *testing.T) {
	s := serveIssued(t)
	x := s.x
	s.signIn("owner")
	live := logins(t)[0]

	s.served.signIn("owner", "owner1234", "read")
	x.Contains(run(t, cli.NewCmdAuth(), "whoami"), "allowed only: /loft.*/Get")
	_, _, err := ranAs(t, root(), "asset", "add", `{"name": "노트북"}`)
	x.ErrorContains(err, "this credential is not for that")
	x.True(s.is.Revoked(live))
	x.Empty(logins(t))

	session := s.terminal()
	status, _ := s.http(http.MethodGet, "/session", session, nil)
	x.Equal(http.StatusOK, status)
	s.signIn("owner")
	status, _ = s.http(http.MethodGet, "/session", session, nil)
	x.Equal(http.StatusUnauthorized, status)

	_, _, err = ranAs(t, cli.NewCmdAuth(), "login", "--url", s.url, "--allow", "read", "--no-wait")
	x.ErrorContains(err, "--allow is approved in the app")
	x.Equal(2, pdcmd.ExitCode(err))
}

// TestADeploymentThatNamesNoIssuerApprovesATerminal: it says so, at the address
// its page would otherwise answer with itself, and `loft auth login` is what it
// was; the words that are a sign-in's through an issuer are refused, and not
// passed over.
func TestADeploymentThatNamesNoIssuerApprovesATerminal(t *testing.T) {
	s := serveWith(t, func(c *cmd.Config) {
		c.App.Web = t.TempDir()
		require.NoError(t, os.WriteFile(filepath.Join(c.App.Web, "index.html"), []byte("<!doctype html>"), 0o644))
	})
	x := s.x
	_, err := authoidc.AskTerminalWay(t.Context(), nil, s.url)
	x.ErrorIs(err, authoidc.ErrNoTerminalWay)
	s.signIn("kim", "kim-password")
	x.Contains(run(t, cli.NewCmdAuth(), "whoami"), "kim")

	for _, args := range [][]string{{"--no-wait"}, {"--wait", "5"}, {"--json"}} {
		out, _, err := ranAs(t, cli.NewCmdAuth(), append([]string{"login"}, args...)...)
		x.ErrorContains(err, "this deployment names no issuer for a terminal", args)
		x.Equal(2, pdcmd.ExitCode(err))
		if args[0] == "--json" {
			x.Contains(out, `"failed"`)
		}
	}
	t.Setenv("LOFT_TOKEN", "anything")
	_, _, err = ranAs(t, cli.NewCmdAuth(), "login", "--no-wait")
	x.ErrorContains(err, "unset it to sign in", "being approved would change nothing either")
	n, err := s.s.Ent.CliLogin.Query().Where(clilogin.State("pending")).Count(t.Context())
	x.NoError(err)
	x.Zero(n, "none was begun")
}

// TestAnEndedMemberIsToldAndSignedInToNothing: the issuer signs them in, and
// the deployment refuses: the command exits as a refusal does, with what to do
// next, and leaves nothing behind -- here, or at the issuer.
func TestAnEndedMemberIsToldAndSignedInToNothing(t *testing.T) {
	s := serveIssued(t)
	x := s.x
	kim := s.who("kim")
	_, err := s.s.Base.Holder().Erase(t.Context(), app.HolderRef_builder{Id: kim.Bytes()}.Build())
	x.NoError(err)

	s.is.SignInAs(kim.String())
	s.is.ApproveAfter(1)
	out, _, err := ranAs(t, cli.NewCmdAuth(), "login", "--url", s.url, "--device")
	x.ErrorContains(err, "your membership here was ended: sign in to Loft in a browser once, then sign the terminal in again")
	x.Equal(4, pdcmd.ExitCode(err))
	x.Empty(out)
	x.Empty(logins(t))
	x.Len(s.is.Revocations(), 2, "the refresh token and the access token")
	_, err = os.Stat(os.Getenv("LOFT_CLIENT_CONFIG"))
	x.ErrorIs(err, fs.ErrNotExist, "no connection was kept")
}

// TestATokenInTheEnvironment: ahead of what is kept, and with an address where
// nothing is, for a machine nobody signs in on.
func TestATokenInTheEnvironment(t *testing.T) {
	s := serveIssued(t)
	x := s.x
	s.signIn("kim")
	b, err := os.ReadFile(func() string {
		vs, _ := filepath.Glob(os.Getenv("LOFT_CLIENT_CONFIG") + ".logins/*.json")
		return vs[0]
	}())
	x.NoError(err)
	var kept struct {
		AccessToken string `json:"access_token"`
	}
	x.NoError(json.Unmarshal(b, &kept))
	s.signIn("owner")
	x.Contains(run(t, cli.NewCmdAuth(), "whoami"), "owner")

	t.Setenv("LOFT_TOKEN", kept.AccessToken)
	out := run(t, cli.NewCmdAuth(), "whoami")
	x.Contains(out, "kim")
	x.Contains(out, "with the token in LOFT_TOKEN")
	_, _, err = ranAs(t, cli.NewCmdAuth(), "login", "--url", s.url)
	x.ErrorContains(err, "unset it to sign in")
	x.Equal(2, pdcmd.ExitCode(err))
	_, _, err = ranAs(t, cli.NewCmdAuth(), "login", "--url", s.url, "--with-token")
	x.ErrorContains(err, "a connection keeps no token made elsewhere")

	// Signing out is of what is kept, and says what is still in the way.
	x.Equal("signed out\nLOFT_TOKEN is still set, and the commands are still sent with it\n", run(t, cli.NewCmdAuth(), "logout"))
	x.Contains(run(t, root(), "--url", s.url, "auth", "whoami"), "kim", "with no connection kept")
	_, _, err = ranAs(t, root(), "--url", "http://loft.example", "asset", "ls")
	x.ErrorContains(err, "a token is sent over HTTPS")

	t.Setenv("LOFT_TOKEN", "nobodys")
	_, _, err = ranAs(t, root(), "--url", s.url, "asset", "ls")
	x.Equal(4, pdcmd.ExitCode(err), "%v", err)
}

// TestAWatchOutlivesTheTokenItWasOpenedWith: the server ends a stream with its
// credential, and says why in a detail of the error, which has to come through
// this program's own reading of the protocol for `--retry` to open it again.
func TestAWatchOutlivesTheTokenItWasOpenedWith(t *testing.T) {
	s := serveIssued(t)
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
	x.NotContains(errs.String(), "reconnecting", "it was no fault")
	cancel()
	x.NoError(<-done)

	_, _, err := ranAs(t, root(), "asset", "watch", "-o", "name", id)
	x.ErrorContains(err, "the stream ended with its credential")
	x.ErrorContains(err, "--retry")
	x.Equal(4, pdcmd.ExitCode(err))
}
