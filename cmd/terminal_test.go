package cmd_test

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"testing"
	"time"

	"github.com/lesomnus/payday/auth/authoidc/oidctest"
	"github.com/lesomnus/payday/pderr"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/roster/terminal"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/ent/holder"
	"github.com/lesomnus/loft/server/tenancy"
)

// Signing in from a terminal (`auth.terminal`, D98): where this server says it
// is done, and the issuer's access token it leaves, read as the member it
// names. A key of roster's is read by the same handler: `internal/identity`'s
// tests hold it to either roster, and `cli`'s sign one in at an account app.

const (
	terminalClient = "loft-cli"
	apiAudience    = "urn:example:loft:api"
)

// newTerminalWorld is an [ssoWorld] whose deployment signs a terminal in
// through its issuer, with the command line's client there: a public one. Its
// tokens are typed as Hydra types them, which is the issuer a deployment has.
func newTerminalWorld(t *testing.T) *ssoWorld {
	t.Helper()
	w := newSsoWorld(t, func(c *cmd.Config) {
		c.Auth.Terminal = cmd.TerminalConfig{ClientId: terminalClient, Audience: apiAudience, Scopes: []string{"openid", "offline_access"}}
	})
	w.is.Register(oidctest.Client{Id: terminalClient, Audiences: []string{apiAudience, "urn:example:other:api"}})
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

func (w *ssoWorld) isMember(id pdid.Id) bool {
	n, err := w.s.Ent.Holder.Query().Where(holder.Id(id.Uuid()), holder.DateErasedIsNil()).Exist(context.Background())
	w.x.NoError(err)
	return n
}

// asked is what the server answers of where a terminal signs in.
func (w *ssoWorld) asked(method string) (int, string, string) {
	r, err := http.NewRequest(method, w.app.URL+terminal.WayPath, nil)
	w.x.NoError(err)
	res, err := http.DefaultClient.Do(r)
	w.x.NoError(err)
	defer res.Body.Close()
	b, err := io.ReadAll(res.Body)
	w.x.NoError(err)
	return res.StatusCode, res.Header.Get("Content-Type"), string(b)
}

// TestTheServerSaysWhereATerminalSignsIn: what the configuration names and
// nothing else, beside the page, which answers every other path; and 404 where
// it names nowhere, which `loft auth login` reads as that.
func TestTheServerSaysWhereATerminalSignsIn(t *testing.T) {
	w := newTerminalWorld(t)
	x := w.x
	code, kind, body := w.asked(http.MethodGet)
	x.Equal(http.StatusOK, code)
	x.Equal("application/json", kind)
	x.JSONEq(`{"issuer":"`+w.is.URL+`","client_id":"loft-cli","audience":"urn:example:loft:api","scopes":["openid","offline_access"]}`, body)
	code, _, _ = w.asked(http.MethodHead)
	x.Equal(http.StatusOK, code)
	code, _, _ = w.asked(http.MethodPost)
	x.Equal(http.StatusMethodNotAllowed, code)

	// An issuer the page signs in through is not said to be a terminal's.
	w = newSsoWorld(t, nil)
	code, _, body = w.asked(http.MethodGet)
	w.x.Equal(http.StatusNotFound, code, body)
	w.x.NotContains(body, "<!doctype html>")
}

func TestATerminalsAccessTokenIsServedAsItsMember(t *testing.T) {
	w := newTerminalWorld(t)
	x := w.x
	park := w.person("park")
	token := w.terminal(park)
	x.False(w.isMember(park))
	before := w.sessions()

	// A member from the first time they are seen, as in a browser (D85).
	v, err := w.me(token)
	x.NoError(err)
	x.Equal(park.Bytes(), v.GetHolder().GetId())
	x.Equal("acme", v.GetTenant().GetAlias())
	x.True(w.isMember(park))
	x.Equal(before, w.sessions(), "a session was written for a token")

	// What they may call is their roles', as for a session.
	assets := app.NewAssetServiceClient(w.conn)
	_, err = assets.Search(bearing(token), app.AssetSearchRequest_builder{}.Build())
	x.NoError(err)
	_, err = assets.Move(bearing(token), app.AssetMoveRequest_builder{}.Build())
	x.Equal(codes.PermissionDenied, status.Code(err), "a member moved something")

	// A browser's call is read as it was, whatever else it carries: a proxy
	// that signs people in to itself adds a bearer of its own.
	ctx := metadata.AppendToOutgoingContext(w.owner, "authorization", "Bearer a-proxys-own")
	v, err = app.NewPartyServiceClient(w.conn).Me(ctx, &app.PartyMeRequest{})
	x.NoError(err)
	x.Equal("owner", v.GetHolder().GetAlias())
}

// TestATokenThatIsNotForThisApiIsRefused: what the issuer signed for something
// else, or for nobody here, is nobody's -- and makes nobody a member for having
// been sent.
func TestATokenThatIsNotForThisApiIsRefused(t *testing.T) {
	w := newTerminalWorld(t)
	park := w.person("park")
	w.is.SignInAs(park.String())
	refused := func(t *testing.T, token string, code codes.Code) error {
		t.Helper()
		_, err := w.me(token)
		require.Equal(t, code, status.Code(err), "%v", err)
		return err
	}

	t.Run("another API's", func(t *testing.T) {
		v, _ := w.tokens(terminalClient, "urn:example:other:api")
		refused(t, v, codes.Unauthenticated)
	})
	t.Run("another client's, for this API", func(t *testing.T) {
		w.is.Register(oidctest.Client{Id: "some-page", Audiences: []string{apiAudience}})
		v, _ := w.tokens("some-page", apiAudience)
		refused(t, v, codes.Unauthenticated)
	})
	t.Run("an ID token", func(t *testing.T) {
		_, v := w.tokens(terminalClient, apiAudience)
		refused(t, v, codes.Unauthenticated)
	})
	t.Run("one that has run out", func(t *testing.T) {
		w.is.Fault(oidctest.Expired)
		t.Cleanup(w.is.Clear)
		v, _ := w.tokens(terminalClient, apiAudience)
		refused(t, v, codes.Unauthenticated)
	})
	t.Run("one nobody signed", func(t *testing.T) {
		w.is.Fault(oidctest.UnknownKey)
		t.Cleanup(w.is.Clear)
		v, _ := w.tokens(terminalClient, apiAudience)
		refused(t, v, codes.Unauthenticated)
	})
	t.Run("no token at all", func(t *testing.T) {
		err := refused(t, "an-operators-key-long-enough-to-be-one", codes.Unauthenticated)
		require.Equal(t, pderr.UnknownToken, pderr.ReasonOf(err))
	})
	t.Run("a key roster never made", func(t *testing.T) {
		err := refused(t, "rt_nobodys", codes.Unauthenticated)
		require.Equal(t, pderr.UnknownToken, pderr.ReasonOf(err))
	})
	require.False(t, w.isMember(park), "a token refused made a member")

	t.Run("one naming nobody in the tenant", func(t *testing.T) {
		nobody := pdid.New(1)
		refused(t, w.terminal(nobody), codes.Unauthenticated)
		require.False(t, w.isMember(nobody))
	})
	t.Run("one naming somebody roster binds no role of Loft's", func(t *testing.T) {
		p, err := w.s.Identity.AddPerson(context.Background(), "unbound", "unbound", pdid.Nil)
		require.NoError(t, err)
		err = refused(t, w.terminal(p.Id), codes.PermissionDenied)
		require.ErrorContains(t, err, "no role of Loft's")
		require.False(t, w.isMember(p.Id))
	})
}

// TestATokenIsHeldToRosterOnEveryCall: a token good a moment ago is refused
// once roster says its person is not, as a session is.
func TestATokenIsHeldToRosterOnEveryCall(t *testing.T) {
	w := newTerminalWorld(t)
	ctx := context.Background()
	for name, do := range map[string]func(who pdid.Id) error{
		"suspended":  func(who pdid.Id) error { return w.s.Identity.Disable(ctx, who) },
		"erased":     func(who pdid.Id) error { return w.s.Identity.ForgetPerson(ctx, who) },
		"signed-out": func(who pdid.Id) error { return w.s.Identity.Invalidate(ctx, who) },
	} {
		t.Run(name, func(t *testing.T) {
			x := require.New(t)
			who := w.person(name)
			token := w.terminal(who)
			_, err := w.me(token)
			x.NoError(err)

			x.NoError(do(who))
			_, err = w.me(token)
			x.Equal(codes.Unauthenticated, status.Code(err), "%v", err)
		})
	}
}

// TestAMembershipEndedHereIsNotTakenUpByAToken: not by one from before the
// end, and not by one a terminal renewed after it, which takes nobody at all.
// Their browser's sign-in takes it up (D88), and the terminal is served again
// after that (D98).
func TestAMembershipEndedHereIsNotTakenUpByAToken(t *testing.T) {
	w := newTerminalWorld(t)
	x := w.x
	park := w.person("park")
	met := w.terminal(park)
	_, err := w.me(met)
	x.NoError(err)

	_, err = w.s.Base.Holder().Erase(context.Background(), app.HolderRef_builder{Id: park.Bytes()}.Build())
	x.NoError(err)
	w.is.Clock(func() time.Time { return time.Now().Add(2 * time.Second) })
	renewed := w.terminal(park)

	for name, token := range map[string]string{"met": met, "renewed": renewed} {
		_, err := w.me(token)
		x.Equal(codes.Unauthenticated, status.Code(err), "%s: %v", name, err)
		x.ErrorContains(err, "sign in to Loft in a browser once, then sign the terminal in again", name)
		x.False(w.isMember(park), name)
	}

	// Nor by one whose holder was found before it ended.
	p, err := w.s.Identity.ById(t.Context(), park.String())
	x.NoError(err)
	_, err = w.s.Members.Enter(t.Context(), p)
	x.ErrorIs(err, tenancy.ErrEnded)

	w.is.Clock(time.Now)
	w.is.SignInAs(park.String())
	x.Equal("/", w.through(w.browser(), "with=google").Header.Get("Location"))
	x.True(w.isMember(park))
	_, err = w.me(w.terminal(park))
	x.NoError(err)
}

func TestATokenIntoAClosedWorkspaceIsRefusedAsASessionIs(t *testing.T) {
	w := newTerminalWorld(t)
	token := w.terminal(w.person("park"))
	_, err := w.me(token)
	w.x.NoError(err)

	w.closeIt("")
	_, err = w.me(token)
	w.refusedClosed(err, "a token")
}

// TestATokenNobodyCanCheckIsNotABadOne: an issuer that cannot be asked is
// Unavailable, which a terminal waits out, and not Unauthenticated, which would
// have it sign in again.
func TestATokenNobodyCanCheckIsNotABadOne(t *testing.T) {
	w := newTerminalWorld(t)
	token := w.terminal(w.person("park"))
	w.is.Intercept(func(res http.ResponseWriter, r *http.Request) bool {
		http.Error(res, "down", http.StatusBadGateway)
		return true
	})
	_, err := w.me(token)
	w.x.Equal(codes.Unavailable, status.Code(err), "%v", err)

	// And nobody else waits on it.
	_, err = app.NewPartyServiceClient(w.conn).Me(w.owner, &app.PartyMeRequest{})
	w.x.NoError(err)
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

// TestADeploymentWithNoTerminalTakesNoToken: the issuer the page signs in
// through is not asked about one.
func TestADeploymentWithNoTerminalTakesNoToken(t *testing.T) {
	w := newSsoWorld(t, nil)
	w.is.Register(oidctest.Client{Id: terminalClient, Audiences: []string{apiAudience}})
	fetched := w.is.KeyFetches()
	_, err := w.me(w.terminal(w.person("park")))
	w.x.Equal(codes.Unauthenticated, status.Code(err), "%v", err)
	w.x.Equal(fetched, w.is.KeyFetches())
}
