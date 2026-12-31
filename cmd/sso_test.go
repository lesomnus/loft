package cmd_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/lesomnus/payday/auth/authoidc/oidctest"
	"github.com/lesomnus/payday/pdid"
	"github.com/stretchr/testify/require"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/ent/holder"
	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/server/sso"
)

// The sign-in through roster's issuer, against an issuer that holds this
// deployment to what a relying party has to send (payday's `oidctest`), and
// through the routes the HTTP listener serves (`cmd.Server.Routes`).

// ssoWorld is a deployment that signs people in through an issuer, served
// over HTTP at the address the issuer sends browsers back to.
type ssoWorld struct {
	*world
	is  *oidctest.Issuer
	app *httptest.Server

	// h is what the address serves: this deployment's routes, unless a test
	// puts another process's in front for a while.
	h   atomic.Pointer[http.Handler]
	mux *http.ServeMux
}

// flowCookie is the cookie a sign-in is carried across the issuer in, as
// payday names it where the address is not HTTPS (`authoidc.Page`).
const flowCookie = "pd_oidc"

func newSsoWorld(t *testing.T, with func(*cmd.Config)) *ssoWorld {
	t.Helper()
	w := &ssoWorld{}
	w.app = httptest.NewServer(http.HandlerFunc(func(res http.ResponseWriter, r *http.Request) { (*w.h.Load()).ServeHTTP(res, r) }))
	t.Cleanup(w.app.Close)

	w.is = oidctest.New(t)
	w.is.Register(oidctest.Client{
		Id:         "loft",
		Secret:     "the-client-secret",
		Redirects:  []string{w.app.URL + "/oidc/callback"},
		PostLogout: []string{w.app.URL + "/"},
	})
	t.Setenv("LOFT_TEST_SSO_SECRET", "the-client-secret")

	// The built UI as well, which is `GET /` on the same mux: the routes
	// have to sit beside it, and once did not.
	web := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(web, "index.html"), []byte("<!doctype html><title>Loft</title>"), 0o644))

	w.world = newWorldWith(t, func(c *cmd.Config) {
		c.App.PublicUrl = w.app.URL
		c.App.AppUrl = w.app.URL
		c.App.Web = web
		c.Auth.Sso = sso.Config{
			Issuer:       w.is.URL,
			ClientId:     "loft",
			ClientSecret: "env:LOFT_TEST_SSO_SECRET",
			Providers: []sso.Provider{
				{Connection: "google", Label: "Google", Mark: "google"},
				{Connection: "microsoft", Label: "Microsoft", Mark: "microsoft"},
				{Connection: "github", Label: "GitHub", Mark: "github"},
			},
		}
		if with != nil {
			with(c)
		}
	})
	w.mux = http.NewServeMux()
	w.s.Routes(w.mux, w.c)
	w.serve(w.mux)

	return w
}

func (w *ssoWorld) serve(h http.Handler) { w.h.Store(&h) }

// browser is a browser that keeps cookies and follows nothing, so each hop
// can be looked at.
func (w *ssoWorld) browser() *http.Client {
	jar, err := cookiejar.New(nil)
	w.x.NoError(err)
	return &http.Client{
		Jar:           jar,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}
}

func get(x *require.Assertions, b *http.Client, at string) *http.Response {
	res, err := b.Get(at)
	x.NoError(err)
	res.Body.Close()
	return res
}

// leave is the button: to the issuer, answering where it sent the browser
// back to.
func (w *ssoWorld) leave(b *http.Client, query string) string {
	res := get(w.x, b, w.app.URL+"/oidc/login?"+query)
	w.x.Equal(http.StatusFound, res.StatusCode, "the button did not leave for the issuer")
	res = get(w.x, b, res.Header.Get("Location"))
	w.x.Equal(http.StatusFound, res.StatusCode, "the issuer did not send the browser back")
	return res.Header.Get("Location")
}

// through is the whole round trip from the button: this deployment, the
// issuer, and back, answering where the callback sent the browser.
func (w *ssoWorld) through(b *http.Client, query string) *http.Response {
	return get(w.x, b, w.leave(b, query))
}

// signOut posts the sign-out as a page would, with what a browser says of
// where it was posted from.
func (w *ssoWorld) signOut(b *http.Client, header ...string) *http.Response {
	r, err := http.NewRequest(http.MethodPost, w.app.URL+"/oidc/logout", nil)
	w.x.NoError(err)
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	for i := 0; i+1 < len(header); i += 2 {
		r.Header.Set(header[i], header[i+1])
	}
	res, err := b.Do(r)
	w.x.NoError(err)
	_, _ = io.Copy(io.Discard, res.Body)
	res.Body.Close()
	return res
}

// who is what `GET /session` answers this browser.
func (w *ssoWorld) who(b *http.Client) (int, map[string]any) {
	res, err := b.Get(w.app.URL + "/session")
	w.x.NoError(err)
	defer res.Body.Close()
	var v map[string]any
	if res.StatusCode == http.StatusOK {
		w.x.NoError(json.NewDecoder(res.Body).Decode(&v))
	}
	return res.StatusCode, v
}

// sessions is how many sessions the table holds.
func (w *ssoWorld) sessions() int {
	n, err := w.s.Ent.Session.Query().Count(context.Background())
	w.x.NoError(err)
	return n
}

// person is somebody at roster who may sign in here.
func (w *ssoWorld) person(alias string) pdid.Id {
	p, err := w.s.Identity.AddPerson(context.Background(), alias, alias, pdid.Nil)
	w.x.NoError(err)
	w.bind(p.Id, "member")
	return p.Id
}

func TestSomebodySignsInThroughTheIssuer(t *testing.T) {
	w := newSsoWorld(t, nil)
	x := w.x
	ctx := context.Background()

	park := w.person("park")
	w.is.SignInAs(park.String())
	b := w.browser()

	// What the page draws: the three buttons, and the form beside them.
	res, err := b.Get(w.app.URL + "/sso")
	x.NoError(err)
	var ways sso.Ways
	x.NoError(json.NewDecoder(res.Body).Decode(&ways))
	res.Body.Close()
	x.True(ways.Sso)
	x.True(ways.Password)
	x.Len(ways.Providers, 3)
	x.Equal("github", ways.Providers[2].Connection)

	// The button: to the issuer, naming the connection, with PKCE and a
	// nonce, and the round trip sealed in a cookie of this browser's.
	res = get(x, b, w.app.URL+"/oidc/login?with=github&next="+url.QueryEscape("/assets?q=rack"))
	x.Equal(http.StatusFound, res.StatusCode)
	to, err := url.Parse(res.Header.Get("Location"))
	x.NoError(err)
	x.True(strings.HasPrefix(to.String(), w.is.URL+"/"), to.String())
	q := to.Query()
	x.Equal("loft", q.Get("client_id"))
	x.Equal(w.app.URL+"/oidc/callback", q.Get("redirect_uri"))
	x.Equal("openid", q.Get("scope"), "this deployment asks for who somebody is and nothing about them")
	x.Equal("github", q.Get("connection"))
	x.Equal("S256", q.Get("code_challenge_method"))
	x.NotEmpty(q.Get("nonce"))
	var flow *http.Cookie
	for _, c := range res.Cookies() {
		if c.Name == flowCookie {
			flow = c
		}
	}
	x.NotNil(flow, "no cookie carries the round trip")
	x.True(flow.HttpOnly)
	x.Equal(http.SameSiteLaxMode, flow.SameSite)
	x.NotContains(flow.Value, q.Get("state"), "the flow is sealed, not written out")
	x.NotContains(flow.Value, q.Get("nonce"))

	// The issuer, and back: the code exchanged, and the browser where it was
	// going, signed in.
	res = get(x, b, to.String())
	x.Equal(http.StatusFound, res.StatusCode)
	res = get(x, b, res.Header.Get("Location"))
	x.Equal(http.StatusSeeOther, res.StatusCode)
	x.Equal("/assets?q=rack", res.Header.Get("Location"))

	// The secret went in the header, as the client is registered, and the
	// verifier for the challenge went with the code.
	sent := w.is.TokenRequests()
	x.Len(sent, 1)
	x.Equal("loft", sent[0].Basic)
	x.Empty(sent[0].Form.Get("client_secret"), "the secret was sent in the body as well")
	x.NotEmpty(sent[0].Form.Get("code_verifier"))

	// Signed in as the holder `sub` names, a member of the workspace from
	// this first sign-in, by the same identifier (D85).
	code, a := w.who(b)
	x.Equal(http.StatusOK, code)
	x.Equal("park", a["login"])
	x.Equal(park.String(), a["id"])
	members := func() int {
		n, err := w.s.Ent.Holder.Query().Where(holder.Id(park.Uuid())).Count(ctx)
		x.NoError(err)
		return n
	}
	x.Equal(1, members())

	// Signing out, posted from this deployment's page, ends the session
	// here, then sends the browser to the issuer with the token it signed in
	// with, which brings it back to `/`.
	res = w.signOut(b, "Origin", w.app.URL)
	x.Equal(http.StatusSeeOther, res.StatusCode)
	end, err := url.Parse(res.Header.Get("Location"))
	x.NoError(err)
	x.True(strings.HasPrefix(end.String(), w.is.URL+"/"), end.String())
	x.Equal("loft", end.Query().Get("client_id"))
	x.Regexp(`^[\w-]+\.[\w-]+\.[\w-]+$`, end.Query().Get("id_token_hint"))
	x.Equal(w.app.URL+"/", end.Query().Get("post_logout_redirect_uri"))

	code, _ = w.who(b)
	x.Equal(http.StatusUnauthorized, code, "the session outlived signing out")
	res = get(x, b, end.String())
	x.Equal(http.StatusSeeOther, res.StatusCode, "the issuer would not send the browser back")
	x.Equal(w.app.URL+"/", res.Header.Get("Location"))

	// And the same person again is the same member.
	res = w.through(b, "with=google")
	x.Equal(http.StatusSeeOther, res.StatusCode)
	x.Equal("/", res.Header.Get("Location"))
	x.Equal(1, members())

	// A membership ended here is theirs again the next time the issuer
	// vouches for them (D88): who is a member is roster's.
	_, err = w.s.Base.Holder().Erase(ctx, app.HolderRef_builder{Id: park.Bytes()}.Build())
	x.NoError(err)
	b = w.browser()
	res = w.through(b, "with=google")
	x.Equal("/", res.Header.Get("Location"))
	code, a = w.who(b)
	x.Equal(http.StatusOK, code)
	x.Equal(park.String(), a["id"])
	x.Equal(1, members())
}

func TestASignInThroughTheIssuerIsHeldToWhatItStarted(t *testing.T) {
	w := newSsoWorld(t, nil)
	park := w.person("park")
	w.is.SignInAs(park.String())

	signedIn := func(b *http.Client) bool {
		code, _ := w.who(b)
		return code == http.StatusOK
	}

	t.Run("a callback this browser did not start", func(t *testing.T) {
		x := require.New(t)
		b := w.browser()
		at := w.leave(b, "with=google")
		before := w.sessions()

		// Somebody else's browser, with no cookie.
		other := w.browser()
		res := get(x, other, at)
		x.Equal("/?signin=failed", res.Header.Get("Location"))
		x.False(signedIn(other))

		// The browser that started it, but a state of somebody else's.
		u, _ := url.Parse(at)
		q := u.Query()
		q.Set("state", "made-up")
		u.RawQuery = q.Encode()
		res = get(x, b, u.String())
		x.Equal("/?signin=failed", res.Header.Get("Location"))
		x.False(signedIn(b))
		x.Equal(before, w.sessions(), "a session was written for a callback nobody started")
	})

	t.Run("a flow is finished once", func(t *testing.T) {
		x := require.New(t)
		b := w.browser()
		res := get(x, b, w.app.URL+"/oidc/login?with=google")
		flow := ""
		for _, c := range res.Cookies() {
			if c.Name == flowCookie {
				flow = c.Value
			}
		}
		x.NotEmpty(flow)
		at := get(x, b, res.Header.Get("Location")).Header.Get("Location")
		x.Equal("/", get(x, b, at).Header.Get("Location"))
		before := w.sessions()

		// The same callback again, with the cookie put back.
		u, _ := url.Parse(w.app.URL)
		b.Jar.SetCookies(u, []*http.Cookie{{Name: flowCookie, Value: flow, Path: "/"}})
		x.Equal("/?signin=failed", get(x, b, at).Header.Get("Location"))
		x.Equal(before, w.sessions())
	})

	for _, c := range []struct {
		name  string
		fault oidctest.Fault
	}{
		{"a token for another sign-in", oidctest.WrongNonce},
		{"a token for another client", oidctest.WrongAudience},
		{"a token from another issuer", oidctest.WrongIssuer},
		{"a token issued to another party", oidctest.WrongParty},
		{"a token that has run out", oidctest.Expired},
		{"a token signed with a key the issuer does not publish", oidctest.UnknownKey},
		{"a response that does not name the issuer", oidctest.NoIss},
	} {
		t.Run(c.name, func(t *testing.T) {
			x := require.New(t)
			w.is.Fault(c.fault)
			t.Cleanup(w.is.Clear)

			b := w.browser()
			before := w.sessions()
			res := w.through(b, "with=google")
			x.Equal(http.StatusSeeOther, res.StatusCode)
			x.Equal("/?signin=failed", res.Header.Get("Location"))
			x.False(signedIn(b), "a browser was signed in by a token that should not have")
			x.Equal(before, w.sessions(), "a session was written for a token that should not have")
		})
	}

	// An issuer shared with other apps signs in people this deployment does
	// not serve: `sub` is held to the tenant at roster, and to a role of
	// Loft's there.
	t.Run("a token naming nobody in the tenant", func(t *testing.T) {
		x := require.New(t)
		w.is.SignInAs(pdid.New(1).String())
		t.Cleanup(func() { w.is.SignInAs(park.String()) })

		b := w.browser()
		before := w.sessions()
		x.Equal("/?signin=failed", w.through(b, "with=google").Header.Get("Location"))
		x.False(signedIn(b))
		x.Equal(before, w.sessions())
	})
	t.Run("somebody roster binds no role of Loft's", func(t *testing.T) {
		x := require.New(t)
		p, err := w.s.Identity.AddPerson(context.Background(), "unbound", "unbound", pdid.Nil)
		x.NoError(err)
		w.is.SignInAs(p.Id.String())
		t.Cleanup(func() { w.is.SignInAs(park.String()) })

		b := w.browser()
		before := w.sessions()
		x.Equal("/?signin=norole", w.through(b, "with=google").Header.Get("Location"))
		x.False(signedIn(b))
		x.Equal(before, w.sessions())
	})

	t.Run("somebody who said no at the issuer", func(t *testing.T) {
		x := require.New(t)
		w.is.Fault(oidctest.Deny)
		t.Cleanup(w.is.Clear)

		b := w.browser()
		res := w.through(b, "with=google")
		x.Equal("/?signin=refused", res.Header.Get("Location"))
		x.False(signedIn(b))
	})

	t.Run("a connection this deployment does not offer", func(t *testing.T) {
		x := require.New(t)
		x.Equal(http.StatusBadRequest, get(x, w.browser(), w.app.URL+"/oidc/login?with=okta").StatusCode)
	})

	// A sign-in is a redirect, and one to wherever a link said would land
	// somebody who just signed in on a page made to look like this one. What
	// lands is a path here -- its query too -- or `/`, whatever spells another
	// site: a scheme, `//`, a backslash, a control character, or a path that
	// `net/url` decodes and escapes back out as `//`.
	t.Run("it lands on this deployment and nowhere else", func(t *testing.T) {
		here, err := url.Parse(w.app.URL + "/oidc/callback")
		require.NoError(t, err)
		for next, want := range map[string]string{
			"":                       "/",
			"/":                      "/",
			"/assets?q=rack":         "/assets?q=rack",
			"/l/7k2m9q":              "/l/7k2m9q",
			"/%2F%2Fevil.example":    "/%2F%2Fevil.example",
			"https://evil.example/":  "/",
			"//evil.example/x":       "/",
			"///evil.example/x":      "/",
			"/\\evil.example":        "/",
			"/%2Fevil.example/ x":    "/",
			"/%2Fevil.example/\"":    "/",
			"/%2F/evil.example/<":    "/",
			"/%5Cevil.example/ x":    "/%5Cevil.example/%20x",
			"evil":                   "/",
			"javascript:alert(1)":    "/",
			"/ok\r\nSet-Cookie: x=y": "/",
			"/\t/evil.example":       "/",
			"/%09/evil.example":      "/%09/evil.example",
			w.app.URL + "/x":         "/",
		} {
			x := require.New(t)
			res := w.through(w.browser(), "with=google&next="+url.QueryEscape(next))
			got := res.Header.Get("Location")
			x.Equal(want, got, next)
			ref, err := url.Parse(got)
			x.NoError(err, next)
			x.Equal(here.Host, here.ResolveReference(ref).Host, next)
		}
	})
}

// TestASignInIsHeldByTheBrowserAndNothingHere: the round trip to the issuer
// is the browser's to carry. A sign-in begun here and finished in another
// process of the deployment -- whichever a balancer sends the callback to --
// ends signed in, and any number of sign-ins begun by nobody, never finished
// and each asking to land on a long path, leave this process holding nothing
// more than before and the database as it was.
func TestASignInIsHeldByTheBrowserAndNothingHere(t *testing.T) {
	w := newSsoWorld(t, nil)
	x := w.x
	park := w.person("park")
	w.is.SignInAs(park.String())

	t.Run("finished in another process", func(t *testing.T) {
		x := require.New(t)
		other, err := sso.New(w.c.Auth.Sso, w.c.App.App(), true, w.s.Sessions, w.s.Identity, w.s.Members)
		x.NoError(err)
		there := http.NewServeMux()
		other.Mount(there)

		b := w.browser()
		at := w.leave(b, "with=google&next=/assets")
		w.serve(there)
		res := get(x, b, at)
		w.serve(w.mux)
		x.Equal("/assets", res.Header.Get("Location"), "a flow begun here was not one there")
		code, _ := w.who(b)
		x.Equal(http.StatusOK, code)
	})

	// One sign-in first, so that what is kept of the issuer's discovery for
	// the life of the process is kept before anything is counted.
	_ = w.through(w.browser(), "with=google")

	begin := func(next string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodGet, "/oidc/login?with=google&next="+url.QueryEscape(next), nil)
		res := httptest.NewRecorder()
		w.mux.ServeHTTP(res, r)
		return res
	}

	// A path no cookie could bring back is not begun at all (payday's
	// `authoidc.ErrPageFlowTooLarge`): the browser would drop the cookie, and
	// come back from the issuer to nothing.
	over := begin("/" + strings.Repeat("a", 32<<10))
	x.Equal(http.StatusSeeOther, over.Code)
	x.Equal("/?signin=failed", over.Header().Get("Location"), "a sign-in that could not end was sent to the issuer")
	x.Empty(over.Result().Cookies())

	// As long as one that is may be, near enough.
	const n = 16 << 10
	long := "/" + strings.Repeat("a", 2<<10)
	before := w.sessions()
	held := func() uint64 {
		runtime.GC()
		var m runtime.MemStats
		runtime.ReadMemStats(&m)
		return m.HeapAlloc
	}
	was := held()
	for i := range n {
		x.Equal(http.StatusFound, begin(long).Code, "sign-in %d was not begun", i)
	}
	now := held()

	// What that many of them would hold at 2 KiB each is 32 MiB; a quarter
	// of that is room for whatever else the process did meanwhile.
	grew := int64(now) - int64(was)
	x.Less(grew, int64(8<<20), "%d sign-ins begun by nobody left %d bytes held", n, grew)
	x.Equal(before, w.sessions(), "a sign-in begun by nobody wrote a session")
}

// TestASignOutIsPostedFromThisDeploymentsOwnPages: the sign-out changes what
// a browser holds, so a request another site makes the browser send does
// none of it -- not the session, not the issuer's, and not the cookie, which
// an answer that clears it would clear whether or not it came with the
// request. A browser says where a POST came from in `Origin`, and in
// `Sec-Fetch-Site` where it sends none; a request that says neither is no
// page's.
func TestASignOutIsPostedFromThisDeploymentsOwnPages(t *testing.T) {
	w := newSsoWorld(t, nil)
	x := w.x
	park := w.person("park")
	w.is.SignInAs(park.String())

	b := w.browser()
	x.Equal("/", w.through(b, "with=google").Header.Get("Location"))
	before := w.sessions()

	for _, h := range [][]string{
		{"Origin", "https://elsewhere.example"},
		{"Origin", "null"},
		{"Origin", strings.Replace(w.app.URL, "127.0.0.1", "localhost", 1)},
		{"Sec-Fetch-Site", "cross-site"},
		{"Sec-Fetch-Site", "same-site"},
		{"Sec-Fetch-Site", "none"},
		{},
	} {
		// From the browser signed in, as a page elsewhere has it post.
		res := w.signOut(b, h...)
		x.Equal(http.StatusForbidden, res.StatusCode, "%v", h)
		x.Empty(res.Header.Values("Set-Cookie"), "a sign-out from %v answered a cookie", h)
		code, _ := w.who(b)
		x.Equal(http.StatusOK, code, "a sign-out from %v ended the session", h)

		// And as a POST from another site arrives: with no cookie, since the
		// session's is Lax -- whose answer, a cookie cleared, the browser
		// would still take.
		res = w.signOut(&http.Client{CheckRedirect: b.CheckRedirect}, h...)
		x.Equal(http.StatusForbidden, res.StatusCode, "%v", h)
		x.Empty(res.Header.Values("Set-Cookie"), "a sign-out from %v with no cookie answered a cookie", h)
	}
	x.Equal(before, w.sessions())
	x.Empty(w.is.Logouts(), "the issuer was asked to end a session")

	// From this deployment's own page it does all of it.
	res := w.signOut(b, "Sec-Fetch-Site", "same-origin")
	x.Equal(http.StatusSeeOther, res.StatusCode)
	x.NotEmpty(res.Header.Values("Set-Cookie"))
	code, _ := w.who(b)
	x.Equal(http.StatusUnauthorized, code)
	x.Equal(before-1, w.sessions())
}

// TestAPasswordIsNoWayInWhereTheIssuerIsTheOnlyOne is `auth.sso_only` (D28).
func TestAPasswordIsNoWayInWhereTheIssuerIsTheOnlyOne(t *testing.T) {
	w := newSsoWorld(t, func(c *cmd.Config) { c.Auth.SsoOnly = true })
	x := w.x
	ctx := context.Background()

	park := w.person("park")
	x.NoError(w.s.Identity.SetPassword(ctx, park, "correct horse"))

	res, err := w.browser().Post(w.app.URL+"/session", "application/json", bytes.NewBufferString(`{"login":"park","password":"correct horse"}`))
	x.NoError(err)
	res.Body.Close()
	x.Equal(http.StatusForbidden, res.StatusCode)

	res, err = w.browser().Get(w.app.URL + "/sso")
	x.NoError(err)
	defer res.Body.Close()
	var ways sso.Ways
	x.NoError(json.NewDecoder(res.Body).Decode(&ways))
	x.False(ways.Password, "the page is told to draw a form that answers no")

	// And the issuer still lets them in.
	w.is.SignInAs(park.String())
	b := w.browser()
	x.Equal(http.StatusSeeOther, w.through(b, "with=google").StatusCode)
	code, _ := w.who(b)
	x.Equal(http.StatusOK, code)

	t.Run("and a terminal is told of no page that takes one", func(t *testing.T) {
		x := require.New(t)
		c := w.c
		c.Auth.Roster = identity.Config{Addr: "roster.example:443", Key: "rt_x"}
		c.Auth.Terminal = cmd.TerminalConfig{Account: "https://me.example"}
		_, err := cmd.Build(ctx, c)
		x.ErrorContains(err, "auth.terminal.account: auth.sso_only")
	})

	t.Run("and with no issuer it is nobody's", func(t *testing.T) {
		x := require.New(t)
		c := w.c
		c.Auth.Sso = sso.Config{}
		_, err := cmd.Build(ctx, c)
		x.ErrorContains(err, "auth.sso_only")
	})
}

// TestASessionAPasswordMadeEndsHereAlone: beside an issuer, a session a
// password made has nothing at the issuer to end, and signing out does not
// send the browser there.
func TestASessionAPasswordMadeEndsHereAlone(t *testing.T) {
	w := newSsoWorld(t, nil)
	x := w.x
	ctx := context.Background()

	park := w.person("park")
	x.NoError(w.s.Identity.SetPassword(ctx, park, "correct horse"))

	b := w.browser()
	res, err := b.Post(w.app.URL+"/session", "application/json", bytes.NewBufferString(`{"login":"park","password":"correct horse"}`))
	x.NoError(err)
	res.Body.Close()
	x.Equal(http.StatusNoContent, res.StatusCode)

	res = w.signOut(b, "Origin", w.app.URL)
	x.Equal(http.StatusSeeOther, res.StatusCode)
	x.Equal(w.app.URL+"/", res.Header.Get("Location"))
	x.Empty(w.is.Logouts(), "the issuer was asked to end a session it never had")
	code, _ := w.who(b)
	x.Equal(http.StatusUnauthorized, code)
}
