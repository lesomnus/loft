package cmd

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/url"

	"github.com/lesomnus/otx/log"
	"github.com/lesomnus/payday/auth"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/roster/terminal"

	"github.com/lesomnus/loft/internal/ent"
	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/server/sso"
	"github.com/lesomnus/loft/server/tenancy"
)

// TerminalConfig is `auth.terminal`: where somebody signs in from a terminal
// (`loft auth login`), which is roster's to carry out and this server's to
// name (D98). It is answered to anybody at [terminal.WayPath], so nothing in it
// is a secret.
//
// Two roads, and a deployment may have either or both: the issuer of
// `auth.sso.issuer`, for which it says ClientId and Audience, and roster's
// account app, for which it says Account. With neither, nobody signs in from a
// terminal here.
type TerminalConfig struct {
	// ClientId is what the issuer knows the command line as: a public client,
	// since a program on somebody's machine keeps no secret. It is not
	// `auth.sso.client_id`, whose secret is this server's.
	ClientId string `yaml:"client_id"`

	// Audience is what this deployment's API is called at the issuer, and an
	// access token for anything else is refused. It is the name of no client
	// there: an ID token's audience is the client it was issued to, so an API
	// called what a client is would take ID tokens.
	Audience string `yaml:"audience"`

	// Scopes are what the command line asks the issuer for; none is payday's
	// own choice. What somebody may call is what roster binds them (D89), and
	// no scope.
	Scopes []string `yaml:"scopes"`

	// Account is the address of the tenant's account app, as a person's browser
	// reaches it, with `account.terminal` on there: a sign-in ends with a key
	// of roster's for Loft, and it is the one road for a sign-in narrowed to
	// some methods (`--allow`). It is said here and not taken from
	// `auth.roster.account_url`, which a deployment whose account app signs no
	// terminal in has as well. It is an external roster's. Beside
	// `auth.sso_only` the tenant takes no password there either, which `serve`
	// asks roster as it starts ([Server.CheckPasswords]).
	Account string `yaml:"account"`
}

// way is where a terminal signs in to this deployment, refused where the
// configuration could not work, or would take a token it should not.
func (c AuthConfig) way() (terminal.Way, error) {
	t, w := c.Terminal, terminal.Way{}
	switch {
	case t.ClientId == "" && t.Audience == "" && len(t.Scopes) == 0:
	case !c.Sso.On():
		return w, errors.New("auth.terminal: client_id, audience and scopes are the issuer's, and auth.sso.issuer names none")
	case t.ClientId == "":
		return w, errors.New("auth.terminal.client_id: the issuer has to know the command line as something")
	case t.ClientId == c.Sso.ClientId:
		return w, errors.New("auth.terminal.client_id: is auth.sso.client_id, whose secret is this server's; a command line is a public client of its own")
	case t.Audience == "":
		return w, errors.New("auth.terminal.audience: a token has to be for this deployment's API, which has to be called something")
	case t.Audience == t.ClientId, t.Audience == c.Sso.ClientId:
		return w, errors.New("auth.terminal.audience: is a client's id, so an ID token would be read as an access token; call the API something no client is called, such as urn:example:loft:api")
	default:
		w.Issuer, w.ClientId, w.Audience, w.Scopes = c.Sso.Issuer, t.ClientId, t.Audience, t.Scopes
	}
	if t.Account != "" {
		if c.Roster.Embedded() {
			return w, errors.New("auth.terminal.account: an account app is in front of a roster of its own, and auth.roster.addr names none")
		}
		u, err := url.Parse(t.Account)
		if err != nil || !terminal.Private(u) {
			return w, fmt.Errorf("auth.terminal.account: %q is not an https address, which a password is sent to; http is taken for this machine alone", t.Account)
		}
		w.Account, w.App = t.Account, identity.Agent
	}

	return w, nil
}

// CheckPasswords refuses a deployment that takes no password
// (`auth.sso_only`) and sends its terminals to roster's account app while the
// tenant takes one there, which `serve` asks as it starts. What signs somebody
// in at that page is roster's to say (`config.password` of the tenant), so this
// is a check at the start and no more: roster's operator may turn passwords on
// again while Loft runs, and Loft does not stop them.
//
// A roster that cannot be asked is said and served over, as in [Server.Follow]:
// it signs nobody in either.
func (s *Server) CheckPasswords(ctx context.Context, c AuthConfig) error {
	if !c.SsoOnly || s.Terminal.Account == "" {
		return nil
	}
	takes, err := s.Identity.TakesPassword(ctx)
	if err != nil {
		log.From(ctx).WarnContext(ctx, "auth.sso_only: roster could not be asked whether its account app (auth.terminal.account) takes a password, which is not known until the next start", slog.Any("err", err))
		return nil
	}
	if takes {
		return errors.New("auth.terminal.account: auth.sso_only takes no password, and roster's account app takes one from this tenant: " +
			"turn passwords off for the tenant at roster (its config.password: false), or leave auth.terminal.account out, so that a terminal signs in at the issuer alone")
	}
	return nil
}

// errEnded is a membership ended here, told in what to do about it: signing
// the terminal in again alone gets another token refused the same.
const errEnded = auth.Refusal("your membership here was ended: sign in to Loft in a browser once, then sign the terminal in again")

// bearers is who a terminal's credential is here: whom roster says it is
// ([identity.Store.Bearer]), who is a member. Somebody who was never one is made
// one by the first call, as by the first sign-in in a browser (D87); a
// membership ended here is not taken up again (D98), since a terminal renews
// its token with nobody there, and one left running would bring its person back
// within the hour.
type bearers struct {
	of      auth.Handler
	db      *ent.Client
	people  sso.People
	members tenancy.Members
}

func (b bearers) Handle(ctx context.Context) (auth.Identity, error) {
	id, err := b.of.Handle(ctx)
	if err != nil {
		return auth.Identity{}, err
	}
	if err := b.enter(ctx, id.Id); err != nil {
		return auth.Identity{}, err
	}
	return id, nil
}

func (b bearers) enter(ctx context.Context, who string) error {
	member, err := pdid.Parse(who)
	if err != nil {
		return fmt.Errorf("%w: %w", auth.ErrUnavailable, err)
	}
	switch h, err := b.db.Holder.Get(ctx, member.Uuid()); {
	case ent.IsNotFound(err):
	case err != nil:
		return fmt.Errorf("%w: %w", auth.ErrUnavailable, err)
	case h.DateErased != nil:
		return errEnded
	default:
		return nil
	}

	p, err := b.people.ById(ctx, who)
	switch {
	case errors.Is(err, identity.ErrNoPerson), errors.Is(err, identity.ErrRefused):
		// Gone, or suspended, since roster was asked about the credential.
		return fmt.Errorf("%w: %v", auth.Refusal("this sign-in is over: sign in again"), err)
	case err != nil:
		return fmt.Errorf("%w: %w", auth.ErrUnavailable, err)
	}
	switch _, err := b.members.Enter(ctx, p); {
	case errors.Is(err, tenancy.ErrEnded):
		return errEnded
	case errors.Is(err, tenancy.ErrNoRole), errors.Is(err, tenancy.ErrNoWorkspace):
		// Statuses, whose words are for whoever signed in.
		return err
	case err != nil:
		return fmt.Errorf("%w: somebody roster vouched for is no member here: %w", auth.ErrUnavailable, err)
	}
	return nil
}
