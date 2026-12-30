package cmd_test

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/lesomnus/payday/auth"
	"github.com/lesomnus/payday/auth/authoidc/oidctest"
	"github.com/lesomnus/payday/pdid"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/ent"
	"github.com/lesomnus/loft/internal/ent/holder"
	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/server/session"
	"github.com/lesomnus/loft/server/sso"
)

// A terminal signed in through the issuer (`auth.sso.terminal`): its access
// token, read by the public server as the member it names.

const (
	terminalClient = "loft-cli"
	apiAudience    = "urn:example:loft:api"
)

// newTerminalWorld is an [ssoWorld] whose deployment takes a terminal's
// access tokens, with the command line's client at the issuer: a public one.
// Its tokens are typed as Hydra types them, which is the issuer a deployment
// has.
func newTerminalWorld(t *testing.T) *ssoWorld {
	t.Helper()
	w := newSsoWorld(t, func(c *cmd.Config) {
		c.Auth.Sso.Terminal = sso.Terminal{ClientId: terminalClient, Audience: apiAudience, UntypedAccessToken: true}
	})
	w.is.Register(oidctest.Client{Id: terminalClient, Audiences: []string{apiAudience, "urn:example:other:api"}})
	w.is.Register(oidctest.Client{Id: "another-cli", Audiences: []string{apiAudience}})
	w.is.UntypedAccessToken(true)
	return w
}

// tokens is a sign-in by device code at the issuer, approved as whoever it
// signs in: what the issuer answers a command line.
func (w *ssoWorld) tokens(client, audience string) (access, id string) {
	post := func(path string, form url.Values) map[string]any {
		res, err := http.PostForm(path, form)
		w.x.NoError(err)
		defer res.Body.Close()
		v := map[string]any{}
		w.x.NoError(json.NewDecoder(res.Body).Decode(&v))
		w.x.Equal(http.StatusOK, res.StatusCode, "%s: %v", path, v)
		return v
	}
	res, err := http.Get(w.is.URL + "/.well-known/openid-configuration")
	w.x.NoError(err)
	defer res.Body.Close()
	at := struct {
		Token  string `json:"token_endpoint"`
		Device string `json:"device_authorization_endpoint"`
	}{}
	w.x.NoError(json.NewDecoder(res.Body).Decode(&at))

	d := post(at.Device, url.Values{"client_id": {client}, "scope": {"openid offline_access"}, "audience": {audience}})
	w.x.True(w.is.Approve(d["user_code"].(string)))
	v := post(at.Token, url.Values{
		"client_id": {client}, "device_code": {d["device_code"].(string)},
		"grant_type": {"urn:ietf:params:oauth:grant-type:device_code"},
	})
	return v["access_token"].(string), v["id_token"].(string)
}

// terminal is a sign-in of `who`'s from loft's command line.
func (w *ssoWorld) terminal(who pdid.Id) string {
	w.is.SignInAs(who.String())
	v, _ := w.tokens(terminalClient, apiAudience)
	return v
}

func bearing(token string) context.Context {
	return metadata.AppendToOutgoingContext(context.Background(), "authorization", "Bearer "+token)
}

// me calls as whoever a token names.
func (w *ssoWorld) me(token string) (*app.PartyMeResponse, error) {
	return app.NewPartyServiceClient(w.conn).Me(bearing(token), &app.PartyMeRequest{})
}

// whoami is what `GET /session` answers a token.
func (w *ssoWorld) whoami(token string) (int, string) {
	r := httptest.NewRequest(http.MethodGet, "/session", nil)
	r.Header.Set("Authorization", "Bearer "+token)
	rec := httptest.NewRecorder()
	w.mux.ServeHTTP(rec, r)
	return rec.Code, rec.Body.String()
}

// refused is a token both roads refuse: a call, with `code`, and `GET
// /session`, with `http`.
func (w *ssoWorld) refused(t *testing.T, token string, code codes.Code, http int) error {
	t.Helper()
	_, err := w.me(token)
	require.Equal(t, code, status.Code(err), "%v", err)
	got, body := w.whoami(token)
	require.Equal(t, http, got, body)
	return err
}

func (w *ssoWorld) isMember(id pdid.Id) bool {
	n, err := w.s.Ent.Holder.Query().Where(holder.Id(id.Uuid()), holder.DateErasedIsNil()).Exist(context.Background())
	w.x.NoError(err)
	return n
}

func TestATerminalsAccessTokenIsServedAsItsMember(t *testing.T) {
	w := newTerminalWorld(t)
	x := w.x
	park := w.person("park")
	token := w.terminal(park)
	x.False(w.isMember(park))
	before := w.sessions()

	// `GET /session` first, which is what `loft auth login` asks: a member
	// from the first time they are seen, as in a browser (D85).
	code, body := w.whoami(token)
	x.Equal(http.StatusOK, code, body)
	var a session.Answer
	x.NoError(json.Unmarshal([]byte(body), &a))
	x.Equal(park.String(), a.Id)
	x.Equal("park", a.Login)
	x.Equal("acme", a.Workspace.Alias)
	x.Empty(a.Allow, "a token is narrowed to nothing")
	x.True(w.isMember(park))

	v, err := w.me(token)
	x.NoError(err)
	x.Equal(park.Bytes(), v.GetHolder().GetId())
	x.Equal(before, w.sessions(), "a session was written for a token")

	// What they may call is their roles', as for a session.
	assets := app.NewAssetServiceClient(w.conn)
	_, err = assets.Search(bearing(token), app.AssetSearchRequest_builder{}.Build())
	x.NoError(err)
	_, err = assets.Move(bearing(token), app.AssetMoveRequest_builder{}.Build())
	x.Equal(codes.PermissionDenied, status.Code(err), "a member moved something")

	t.Run("by an RPC first", func(t *testing.T) {
		x := require.New(t)
		choi := w.person("choi")
		v, err := w.me(w.terminal(choi))
		x.NoError(err)
		x.Equal(choi.Bytes(), v.GetHolder().GetId())
	})

	t.Run("typed as RFC 9068 asks", func(t *testing.T) {
		w.is.UntypedAccessToken(false)
		t.Cleanup(func() { w.is.UntypedAccessToken(true) })
		_, err := w.me(w.terminal(park))
		require.NoError(t, err)
	})

	// A browser's call is read as it was, whatever else it carries: a proxy
	// that signs people in to itself adds a bearer of its own.
	t.Run("a session's cookie is asked first", func(t *testing.T) {
		x := require.New(t)
		ctx := metadata.AppendToOutgoingContext(w.owner, "authorization", "Bearer a-proxys-own")
		v, err := app.NewPartyServiceClient(w.conn).Me(ctx, &app.PartyMeRequest{})
		x.NoError(err)
		x.Equal("owner", v.GetHolder().GetAlias())

		r := httptest.NewRequest(http.MethodGet, "/session", nil)
		r.Header.Set("Cookie", cookieOf(w.owner))
		r.Header.Set("Authorization", "Bearer a-proxys-own")
		rec := httptest.NewRecorder()
		w.mux.ServeHTTP(rec, r)
		x.Equal(http.StatusOK, rec.Code)
		x.Contains(rec.Body.String(), `"login":"owner"`)
	})

	// What another terminal is approved by is a session: one approved by a
	// token would outlive it by days.
	t.Run("and approves no other terminal", func(t *testing.T) {
		approve := func(header, v string) int {
			r := httptest.NewRequest(http.MethodPost, "/cli/logins/approve", strings.NewReader(`{"code":"ABCD-EFGH"}`))
			r.Header.Set("Content-Type", "application/json")
			r.Header.Set(header, v)
			rec := httptest.NewRecorder()
			w.mux.ServeHTTP(rec, r)
			return rec.Code
		}
		require.Equal(t, http.StatusUnauthorized, approve("Authorization", "Bearer "+token))
		require.NotEqual(t, http.StatusUnauthorized, approve("Cookie", cookieOf(w.owner)), "a session is asked about the code")
	})
}

// TestATokenThatIsNotThisTerminalsIsRefused: what the issuer signed for
// something else, or for nobody here, is nobody's -- and makes nobody a
// member for having been sent.
func TestATokenThatIsNotThisTerminalsIsRefused(t *testing.T) {
	w := newTerminalWorld(t)
	park := w.person("park")
	w.is.SignInAs(park.String())

	const no = http.StatusUnauthorized
	t.Run("another API's", func(t *testing.T) {
		v, _ := w.tokens(terminalClient, "urn:example:other:api")
		w.refused(t, v, codes.Unauthenticated, no)
	})
	t.Run("another client's", func(t *testing.T) {
		v, _ := w.tokens("another-cli", apiAudience)
		err := w.refused(t, v, codes.Unauthenticated, no)
		require.Contains(t, err.Error(), "not issued to loft's command line")
	})
	t.Run("an ID token", func(t *testing.T) {
		_, v := w.tokens(terminalClient, apiAudience)
		w.refused(t, v, codes.Unauthenticated, no)
	})
	t.Run("an ID token that names the API", func(t *testing.T) {
		now := time.Now()
		v := w.is.Sign("JWT", map[string]any{
			"iss": w.is.URL, "sub": park.String(), "aud": []string{terminalClient, apiAudience},
			"client_id": terminalClient, "jti": "x", "iat": now.Unix(), "exp": now.Add(time.Hour).Unix(),
		})
		w.refused(t, v, codes.Unauthenticated, no)
	})
	t.Run("one that has run out", func(t *testing.T) {
		w.is.Fault(oidctest.Expired)
		t.Cleanup(w.is.Clear)
		v, _ := w.tokens(terminalClient, apiAudience)
		w.refused(t, v, codes.Unauthenticated, no)
	})
	t.Run("one nobody signed", func(t *testing.T) {
		w.is.Fault(oidctest.UnknownKey)
		t.Cleanup(w.is.Clear)
		v, _ := w.tokens(terminalClient, apiAudience)
		w.refused(t, v, codes.Unauthenticated, no)
	})
	t.Run("no JWT at all", func(t *testing.T) {
		w.refused(t, "an-operators-key-long-enough-to-be-one", codes.Unauthenticated, no)
	})
	require.False(t, w.isMember(park), "a token refused made a member")

	t.Run("one naming nobody in the tenant", func(t *testing.T) {
		nobody := pdid.New(1)
		w.refused(t, w.terminal(nobody), codes.Unauthenticated, no)
		require.False(t, w.isMember(nobody))

		// Whoever `sub` is, is asked as the callback asks it, and not left
		// to how they stand.
		h, err := w.s.Sso.Tokens(t.Context(), good{}, w.s.Ent)
		require.NoError(t, err)
		_, err = h.Handle(metadata.NewIncomingContext(t.Context(), metadata.Pairs("authorization", "Bearer "+w.terminal(nobody))))
		var said auth.Refusal
		require.ErrorAs(t, err, &said)
	})
	t.Run("one naming somebody roster binds no role of Loft's", func(t *testing.T) {
		p, err := w.s.Identity.AddPerson(context.Background(), "unbound", "unbound", pdid.Nil)
		require.NoError(t, err)
		v := w.terminal(p.Id)
		w.refused(t, v, codes.PermissionDenied, http.StatusForbidden)
		_, body := w.whoami(v)
		require.Equal(t, session.NoRole, strings.TrimSpace(body))
		require.False(t, w.isMember(p.Id))
	})
}

// TestATokenIsHeldToRosterOnEveryCall: a token good a moment ago is refused
// once roster says its person is not, as a session is. Each is asked with a
// token that was served before, whose member is not looked up again.
func TestATokenIsHeldToRosterOnEveryCall(t *testing.T) {
	w := newTerminalWorld(t)
	ctx := context.Background()
	for _, c := range []struct {
		name string
		do   func(who pdid.Id) error
	}{
		{"suspended", func(who pdid.Id) error { return w.s.Identity.Disable(ctx, who) }},
		{"erased", func(who pdid.Id) error { return w.s.Identity.ForgetPerson(ctx, who) }},
		{"signed-out", func(who pdid.Id) error { return w.s.Identity.Invalidate(ctx, who) }},
	} {
		t.Run(c.name, func(t *testing.T) {
			x := require.New(t)
			who := w.person(c.name)
			token := w.terminal(who)
			_, err := w.me(token)
			x.NoError(err)

			x.NoError(c.do(who))
			err = w.refused(t, token, codes.Unauthenticated, http.StatusUnauthorized)
			x.Contains(err.Error(), "this sign-in is over")
			x.NotContains(err.Error(), "roster", "which it was is the log's to say")
		})
	}

	// What an issue time gives up (`tokens.claims`): a token issued after
	// is good, though the terminal signed in before.
	t.Run("and one issued after a sign-out everywhere is good", func(t *testing.T) {
		x := require.New(t)
		who := w.person("again")
		x.NoError(w.s.Identity.Invalidate(ctx, who))
		w.is.Clock(func() time.Time { return time.Now().Add(2 * time.Second) })
		t.Cleanup(func() { w.is.Clock(time.Now) })
		token := w.terminal(who)
		_, err := w.me(token)
		x.NoError(err)
	})
}

// TestAMembershipEndedHereIsNotTakenUpByAToken: not by one from before the
// end, and not by one a terminal was renewed after it, which takes nobody at
// all. Their browser's sign-in takes it up (D88), and the terminal is served
// again after that (D97).
func TestAMembershipEndedHereIsNotTakenUpByAToken(t *testing.T) {
	w := newTerminalWorld(t)
	x := w.x
	park := w.person("park")
	met, unmet := w.terminal(park), w.terminal(park)
	_, err := w.me(met)
	x.NoError(err)

	_, err = w.s.Base.Holder().Erase(context.Background(), app.HolderRef_builder{Id: park.Bytes()}.Build())
	x.NoError(err)
	w.is.Clock(func() time.Time { return time.Now().Add(2 * time.Second) })
	renewed := w.terminal(park)

	const what = "sign in to Loft in a browser once, then sign the terminal in again"
	for name, token := range map[string]string{"met": met, "unmet": unmet, "renewed": renewed} {
		err := w.refused(t, token, codes.Unauthenticated, http.StatusUnauthorized)
		x.Contains(status.Convert(err).Message(), what, name)
		_, body := w.whoami(token)
		x.Contains(body, what, name)
		x.False(w.isMember(park), name)
	}

	w.is.Clock(time.Now)
	w.is.SignInAs(park.String())
	x.Equal("/", w.through(w.browser(), "with=google").Header.Get("Location"))
	x.True(w.isMember(park))
	_, err = w.me(w.terminal(park))
	x.NoError(err)
}

// TestAMembershipEndedWhileATokenIsReadStaysEnded: roster is asked between the
// two, so one may end after the token's holder was found to have none ended.
func TestAMembershipEndedWhileATokenIsReadStaysEnded(t *testing.T) {
	w := newTerminalWorld(t)
	x := w.x
	park := w.person("park")
	_, err := w.me(w.terminal(park))
	x.NoError(err)

	rp, err := sso.New(w.c.Auth.Sso, w.app.URL, true, w.s.Sessions, w.s.Identity, ending{w.s.Members, func() {
		_, err := w.s.Base.Holder().Erase(context.Background(), app.HolderRef_builder{Id: park.Bytes()}.Build())
		x.NoError(err)
	}})
	x.NoError(err)
	h, err := rp.Tokens(t.Context(), w.s.Identity, w.s.Ent)
	x.NoError(err)
	_, err = h.Handle(metadata.NewIncomingContext(t.Context(), metadata.Pairs("authorization", "Bearer "+w.terminal(park))))
	x.ErrorContains(err, "your membership here was ended")
	x.False(w.isMember(park))
}

// ending ends a membership as a token's holder is about to be taken for one.
type ending struct {
	sso.Members
	end func()
}

func (e ending) Enter(ctx context.Context, p identity.Person) (*ent.Holder, error) {
	e.end()
	return e.Members.Enter(ctx, p)
}

func TestATokenIntoAClosedWorkspaceIsRefusedAsASessionIs(t *testing.T) {
	w := newTerminalWorld(t)
	x := w.x
	token := w.terminal(w.person("park"))
	_, err := w.me(token)
	x.NoError(err)

	w.closeIt("")
	_, err = w.me(token)
	w.refusedClosed(err, "a token")
	code, body := w.whoami(token)
	x.Equal(http.StatusOK, code, body)
	x.Contains(body, `"closed":`, "and is told that it is closed")
}

// TestATokenNobodyCanCheckIsNotABadOne: an issuer or a roster that cannot be
// asked is Unavailable, which a terminal waits out, and not Unauthenticated,
// which would have it sign in again.
func TestATokenNobodyCanCheckIsNotABadOne(t *testing.T) {
	t.Run("the issuer", func(t *testing.T) {
		w := newTerminalWorld(t)
		token := w.terminal(w.person("park"))
		w.is.Intercept(func(res http.ResponseWriter, r *http.Request) bool {
			http.Error(res, "down", http.StatusBadGateway)
			return true
		})
		w.refused(t, token, codes.Unavailable, http.StatusServiceUnavailable)

		// And nobody else waits on it.
		_, err := app.NewPartyServiceClient(w.conn).Me(w.owner, &app.PartyMeRequest{})
		require.NoError(t, err)
	})

	w := newTerminalWorld(t)
	ctx := metadata.NewIncomingContext(t.Context(), metadata.Pairs("authorization", "Bearer "+w.terminal(w.person("park"))))
	t.Run("roster, of how they stand", func(t *testing.T) {
		x := require.New(t)
		h, err := w.s.Sso.Tokens(t.Context(), down{}, w.s.Ent)
		x.NoError(err)
		_, err = h.Handle(ctx)
		x.ErrorIs(err, auth.ErrUnavailable)
	})
	t.Run("roster, of who they are", func(t *testing.T) {
		x := require.New(t)
		rp, err := sso.New(w.c.Auth.Sso, w.app.URL, true, w.s.Sessions, down{}, w.s.Members)
		x.NoError(err)
		h, err := rp.Tokens(t.Context(), w.s.Identity, w.s.Ent)
		x.NoError(err)
		_, err = h.Handle(ctx)
		x.ErrorIs(err, auth.ErrUnavailable)
	})
}

// TestAStreamEndsWithTheTokenItWasOpenedWith: a call that stays open carries
// its credential once, so what holds it to the token's end is that it is cut
// then -- an hour at most with an issuer's token, where a session's lasts
// days -- and told so, which is what a client opens it again on.
func TestAStreamEndsWithTheTokenItWasOpenedWith(t *testing.T) {
	w := newTerminalWorld(t)
	x := w.x
	assets := app.NewAssetServiceClient(w.conn)
	laptop, err := assets.Add(w.owner, app.AssetAddRequest_builder{Name: "노트북"}.Build())
	x.NoError(err)
	watch := func(ctx context.Context) (grpc.ServerStreamingClient[app.AssetWatchResponse], error) {
		return assets.Watch(ctx, app.AssetWatchRequest_builder{Filters: []*app.AssetFilter{
			app.AssetFilter_builder{Ref: app.AssetRef_builder{Id: laptop.GetId()}.Build()}.Build(),
		}}.Build())
	}
	park := w.person("park")
	_, err = w.me(w.terminal(park))
	x.NoError(err)

	w.is.Lifetime(3 * time.Second)
	token := w.terminal(park)
	ends := time.Now().Add(3 * time.Second)
	// Served first, and nothing changes after: what ends it is the clock.
	s := opened(t, bearing(token), watch)
	_, err = s.Recv()
	x.Equal(codes.Unauthenticated, status.Code(err), "%v", err)
	x.Contains(status.Convert(err).Message(), "the credential this stream was opened with has expired")
	// The end is written in whole seconds, so up to one before.
	x.WithinRange(time.Now(), ends.Add(-1100*time.Millisecond), ends.Add(2*time.Second))

	_, err = w.me(token)
	x.Equal(codes.Unauthenticated, status.Code(err), "and so has any call with it")

	// And a new token opens it again.
	w.is.Lifetime(5 * time.Minute)
	opened(t, bearing(w.terminal(park)), watch)
}

// down is a roster that cannot be asked.
type down struct{}

// good is one with nothing to say against anybody.
type good struct{}

func (good) Held(context.Context, pdid.Id, time.Time) error { return nil }

func (down) Held(context.Context, pdid.Id, time.Time) error { return identity.ErrUnreachable }
func (down) ById(context.Context, string) (identity.Person, error) {
	return identity.Person{}, identity.ErrUnreachable
}

// TestATokensMemberIsLookedUpOnce: making a member writes rows and asks
// roster, so it is a token's first call that does it; what is asked of every
// call is how its person stands.
func TestATokensMemberIsLookedUpOnce(t *testing.T) {
	w := newTerminalWorld(t)
	x := w.x
	n := &lookups{members: w.s.Members, held: w.s.Identity}
	rp, err := sso.New(w.c.Auth.Sso, w.app.URL, true, w.s.Sessions, w.s.Identity, n)
	x.NoError(err)
	h, err := rp.Tokens(t.Context(), n, w.s.Ent)
	x.NoError(err)

	park := w.person("park")
	first, second := w.terminal(park), w.terminal(park)
	for _, token := range []string{first, first, first, second} {
		id, err := h.Handle(metadata.NewIncomingContext(t.Context(), metadata.Pairs("authorization", "Bearer "+token)))
		x.NoError(err)
		x.Equal(park.String(), id.Id)
		x.True(id.Grant.IsWhole())
		x.WithinDuration(time.Now().Add(time.Hour), id.DateExpired, time.Hour, "it ends as the token does")
		x.False(id.DateExpired.IsZero())
	}
	x.EqualValues(2, n.entered.Load(), "once for each token")
	x.EqualValues(4, n.asked.Load(), "at every call")
}

type lookups struct {
	members sso.Members
	held    session.Held

	entered, asked atomic.Int32
}

func (c *lookups) Of(ctx context.Context, p identity.Person) (*ent.Holder, error) {
	return c.members.Of(ctx, p)
}

func (c *lookups) Enter(ctx context.Context, p identity.Person) (*ent.Holder, error) {
	c.entered.Add(1)
	return c.members.Enter(ctx, p)
}

func (c *lookups) Held(ctx context.Context, who pdid.Id, began time.Time) error {
	c.asked.Add(1)
	return c.held.Held(ctx, who, began)
}

// TestADeploymentWithNoTerminalBlockReadsNoBearer: the public server's
// listener reads a session's cookie and nothing else, unless told of a
// terminal's client.
func TestADeploymentWithNoTerminalBlockReadsNoBearer(t *testing.T) {
	w := newSsoWorld(t, nil)
	x := w.x
	x.Nil(w.s.Tokens)
	w.is.Register(oidctest.Client{Id: terminalClient, Audiences: []string{apiAudience}})
	fetched := w.is.KeyFetches()
	w.refused(t, w.terminal(w.person("park")), codes.Unauthenticated, http.StatusUnauthorized)
	x.Equal(fetched, w.is.KeyFetches())

	h, err := w.s.Sso.Tokens(t.Context(), down{}, w.s.Ent)
	x.NoError(err)
	x.Nil(h)
}
