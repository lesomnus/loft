// Package sso is this deployment as a relying party of roster's issuer: the
// sign-in that goes to Google, Microsoft or GitHub and comes back as a member
// (design 9.10, D28).
//
// # Why roster's issuer, and not Google's
//
// Because who somebody is, is roster's (D26). Google, Microsoft and GitHub are
// connections of the tenant this deployment serves at roster, and what comes
// back here is roster's token for a holder in that tenant: `sub` is the
// holder, the same one a password names where a deployment has passwords,
// which is their membership here by the same identifier (D85). So the session
// this mints is the one `POST /session` mints, and nothing after the callback
// knows which way somebody came in -- every call is still held to what roster
// says of them now.
//
// # What it is
//
// payday's relying party, `authoidc.Page`, with what is Loft's beside it:
//
//	GET  /sso                        the ways in, for the sign-in page to draw
//	GET  /oidc/login?with=…&next=…   to the issuer, naming the button's connection
//	GET  /oidc/callback              the code exchanged, the ID token checked, a session
//	POST /oidc/logout                the session ended here, then at the issuer
//
// The round trip is carried by the browser, in a cookie of its own sealed
// under a key drawn from the client's secret (`__Host-pd_oidc`): a sign-in
// that is begun and never finished leaves nothing in this process, and the
// callback may come back to any process of the deployment. A callback is held
// to the cookie of the browser that began it, and where it lands to a path on
// this deployment's origin. The sign-out is a form posted from this
// deployment's own pages and is refused from another origin: an answer that
// clears the cookie is a sign-out, whether or not the cookie came with the
// request.
//
// Who `sub` is, is asked of roster and of the workspace ([Rp.member]): a
// holder of the tenant, and a member here with a role of Loft's. Anybody else
// the issuer signs in is refused, which is what an issuer shared with other
// apps needs.
//
// The sign-in page is this deployment's (`ts/src`), and draws the buttons
// [Config.Providers] names. Each names its connection in the authorization
// request (`connection=`), and roster's Login App sends the browser straight
// there rather than drawing a page that asks again.
//
// # And a terminal
//
// A command line may sign in through the same issuer ([Config.Terminal]), and
// then holds the issuer's tokens itself: no session is minted, and its access
// token is read on every call as the member it names ([Rp.Tokens]).
package sso

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"

	"github.com/lesomnus/otx/log"
	"github.com/lesomnus/payday/auth/authoidc"
	"github.com/lesomnus/payday/auth/authsession"
	"github.com/lesomnus/payday/frame"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/xli/cfg/ref"

	"github.com/lesomnus/loft/internal/ent"
	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/server/tenancy"
)

// Config is the issuer this deployment signs people in through.
type Config struct {
	// Issuer is roster's issuer, where discovery is done: the public URL of
	// its Hydra, over HTTPS (or HTTP on a loopback address, for a checkout).
	// Empty is no single sign-on.
	Issuer string `yaml:"issuer"`

	// ClientId is what the issuer knows this deployment as, and ClientSecret
	// its secret there: `env:NAME`, `file:PATH`, or the secret itself. The
	// client is a confidential one, registered with `client_secret_basic`,
	// `<app_url>/oidc/callback` as its redirect and `<app_url>/` as where a
	// sign-out may come back to.
	ClientId     string `yaml:"client_id"`
	ClientSecret string `yaml:"client_secret"`

	// Providers are the buttons the sign-in page draws, in order. None is one
	// button, and roster's page asks which.
	Providers []Provider `yaml:"providers"`

	// Terminal is a command line signing in through the same issuer. Empty is
	// none, and it signs in by being approved at the app.
	Terminal Terminal `yaml:"terminal"`
}

// On says whether people sign in through an issuer here.
func (c Config) On() bool { return c.Issuer != "" }

// Path is where the sign-in's routes are: `/oidc/login`, `/oidc/callback`
// and `/oidc/logout`, payday's.
const Path = "/oidc"

// Provider is one way in the sign-in page offers.
type Provider struct {
	// Connection is the directory's connection at roster (`Connection.name`),
	// which the authorization request names.
	Connection string `yaml:"connection" json:"connection"`

	// Label is what the button says, and Mark the vendor's mark it carries:
	// `google`, `microsoft`, `github`, or none.
	Label string `yaml:"label" json:"label"`
	Mark  string `yaml:"mark" json:"mark,omitempty"`
}

// Ways is what `GET /sso` answers: how somebody signs in here, for the page to
// draw it.
type Ways struct {
	// Sso says whether there is an issuer at all, and Providers which of its
	// connections to draw a button for.
	Sso       bool       `json:"sso"`
	Providers []Provider `json:"providers"`
	// Password says whether the form is offered beside them.
	Password bool `json:"password"`
}

// People is who an issuer's `sub` is, at roster.
type People interface {
	ById(ctx context.Context, sub string) (identity.Person, error)
}

// Members is who somebody roster vouched for is here: their membership, made
// the first time they sign in and taken up again by one ended here
// ([tenancy.Members.Of]) -- or, for a terminal's access token, not taken up
// again ([tenancy.Members.Enter]).
type Members interface {
	Of(ctx context.Context, p identity.Person) (*ent.Holder, error)
	Enter(ctx context.Context, p identity.Person) (*ent.Holder, error)
}

// Rp is the relying party.
type Rp struct {
	c        Config
	password bool
	people   People
	members  Members

	// page is payday's, and nil with no issuer.
	page *authoidc.Page
}

// What a sign-in that did not end in a session is told apart by, beside
// payday's: a button this deployment does not draw, a `sub` that is nobody
// in the tenant, and roster that could not be asked.
var (
	errNoSuchWay   = errors.New("no such way in")
	errNobody      = errors.New("the issuer named nobody in this tenant")
	errUnavailable = errors.New("who signed in could not be asked")
)

// New is the relying party for a deployment whose browser-facing origin is
// `origin` -- where the issuer sends a browser back, at `/oidc/callback`, and
// where a sign-out ends -- and which offers a password beside it or not.
//
// Nothing is asked of the issuer here: discovery is done at the first sign-in,
// so an issuer that is down when this starts is one that is asked again rather
// than a deployment that does not start.
func New(c Config, origin string, password bool, sessions *authsession.Sessions, people People, members Members, opts ...authoidc.PageOption) (*Rp, error) {
	rp := &Rp{c: c, password: password, people: people, members: members}
	if err := c.terminal(); err != nil {
		return nil, err
	}
	if !c.On() {
		return rp, nil
	}

	if c.ClientId == "" {
		return nil, errors.New("auth.sso.client_id: the issuer has to know this deployment as something")
	}
	plain, err := identity.ResolveRef(c.ClientSecret)
	if err != nil {
		return nil, fmt.Errorf("auth.sso.client_secret: %w", err)
	}
	var secret ref.String
	if err := secret.UnmarshalText([]byte(plain)); err != nil {
		return nil, fmt.Errorf("auth.sso.client_secret: %w", err)
	}
	for _, p := range c.Providers {
		if p.Connection == "" || p.Label == "" {
			return nil, errors.New("auth.sso.providers: each names its connection and what its button says")
		}
	}

	opts = append([]authoidc.PageOption{
		authoidc.WithPageSession(rp.session),
		authoidc.WithAuthParams(rp.connection),
		authoidc.WithRefused(rp.refused),
	}, opts...)
	rp.page, err = authoidc.NewPage(authoidc.PageConfig{
		Issuer:       c.Issuer,
		ClientId:     c.ClientId,
		ClientSecret: secret,
		Origin:       origin,
		Path:         Path,
		// Who somebody is, and nothing about them: `sub` is the whole of
		// what this reads, and roster says the rest.
		Scopes: []string{"openid"},
	}, sessions, opts...)
	if err != nil {
		return nil, fmt.Errorf("auth.sso: %w", err)
	}

	return rp, nil
}

// Redirect is the redirect URI the client is registered with, or empty with
// no issuer.
func (rp *Rp) Redirect() string {
	if rp.page == nil {
		return ""
	}

	return rp.page.Redirect()
}

// Mount serves `GET /sso`, and with an issuer payday's three routes under
// [Path], on a mux of the caller's.
//
// Each by its method and its path, rather than a subtree handed to a mux of
// its own: the built UI is `GET /` on the same mux, and a pattern with no
// method beside it is one `net/http` refuses as neither more nor less
// specific than that one.
func (rp *Rp) Mount(m *http.ServeMux) {
	m.HandleFunc("GET /sso", rp.ways)
	if rp.page != nil {
		rp.page.Mount(m)
	}
}

func (rp *Rp) ways(w http.ResponseWriter, r *http.Request) {
	v := Ways{Sso: rp.c.On(), Providers: []Provider{}, Password: rp.password}
	if rp.c.On() {
		v.Providers = append(v.Providers, rp.c.Providers...)
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(v)
}

// connection is the button pressed, `?with=<connection>`, named in the
// authorization request; one this deployment does not draw is refused.
func (rp *Rp) connection(r *http.Request) (url.Values, error) {
	with := r.URL.Query().Get("with")
	if with == "" {
		return nil, nil
	}
	for _, p := range rp.c.Providers {
		if p.Connection == with {
			return url.Values{"connection": {with}}, nil
		}
	}

	return nil, errNoSuchWay
}

// member is who `sub` is here: the holder roster has by that identifier, and
// their membership of the workspace, made the first time they sign in, as
// `come` has it: [Members.Of] or [Members.Enter].
// Somebody the tenant does not have -- an issuer in front of another tenant
// than this deployment's, or shared with other apps -- is refused
// ([errNobody]), and so is somebody roster binds no role of Loft's
// ([tenancy.ErrNoRole], D89); anything else is [errUnavailable].
//
// The one answer to that, for the callback and for an access token
// ([Rp.Tokens]) alike. What the two differ in is a membership ended here,
// which the callback takes up again and a token is refused for
// ([tenancy.ErrEnded], D97).
func (rp *Rp) member(ctx context.Context, sub string, come func(context.Context, identity.Person) (*ent.Holder, error)) (*ent.Holder, error) {
	p, err := rp.people.ById(ctx, sub)
	switch {
	case errors.Is(err, identity.ErrNoPerson):
		return nil, fmt.Errorf("%w: %w", errNobody, err)
	case err != nil:
		return nil, fmt.Errorf("%w: %w", errUnavailable, err)
	}

	h, err := come(ctx, p)
	switch {
	case errors.Is(err, tenancy.ErrNoRole), errors.Is(err, tenancy.ErrEnded):
		return nil, err
	case err != nil:
		return nil, fmt.Errorf("%w: somebody roster vouched for is no member here: %w", errUnavailable, err)
	}

	return h, nil
}

// session is the session a callback mints: the member the ID token names.
func (rp *Rp) session(ctx context.Context, s authoidc.PageSignedIn) (authsession.Session, error) {
	h, err := rp.member(ctx, s.IdToken.Subject, rp.members.Of)
	if err != nil {
		return authsession.Session{}, err
	}

	return authsession.Session{Id: pdid.Id(h.Id).String(), Grant: frame.Whole()}, nil
}

// refused is where a sign-in that did not end in a session lands: the sign-in
// page, with `?signin=refused` when the person said no at the issuer,
// `norole` for somebody roster binds no role of Loft's, `unavailable` when
// the issuer or roster could not be asked, and `failed` for the rest. Which
// check a callback failed is not the browser's to be told; payday's log line
// says it, and this one what was Loft's to decide. A button this deployment
// does not draw is a request no page of its makes, and is answered as one.
func (rp *Rp) refused(w http.ResponseWriter, r *http.Request, err error) {
	ctx := r.Context()
	to := "failed"
	switch {
	case errors.Is(err, errNoSuchWay):
		http.Error(w, "no such way in", http.StatusBadRequest)
		return
	case errors.Is(err, tenancy.ErrNoRole):
		to = "norole"
	case errors.Is(err, errUnavailable):
		log.From(ctx).WarnContext(ctx, "sso: a sign-in nobody could check", slog.Any("err", err))
		to = "unavailable"
	case errors.Is(err, authoidc.ErrIssuerUnavailable):
		to = "unavailable"
	case errors.Is(err, errNobody):
		log.From(ctx).WarnContext(ctx, "sso: a sign-in did not finish", slog.Any("err", err))
	case errors.Is(err, authoidc.ErrSignInRefused) && r.URL.Path == Path+"/callback" && r.URL.Query().Get("error") == "access_denied":
		to = "refused"
	}
	http.Redirect(w, r, "/?signin="+to, http.StatusSeeOther)
}
