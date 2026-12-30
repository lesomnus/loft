package sso

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"sync"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/lesomnus/payday/auth"
	"github.com/lesomnus/payday/auth/authoidc"
	"github.com/lesomnus/payday/frame"
	"github.com/lesomnus/payday/pdid"

	"github.com/lesomnus/loft/internal/ent"
	"github.com/lesomnus/loft/internal/ent/holder"
	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/server/session"
	"github.com/lesomnus/loft/server/tenancy"
)

// Terminal is a command line signing in through the issuer: which client it
// is there, and what the access tokens it is issued are for. With it the
// public server takes those tokens, beside the session cookie; without it, it
// reads no bearer at all, and a terminal signs in by being approved at the app
// (`server/clilogin`), as it may beside this too.
type Terminal struct {
	// ClientId is what the issuer knows the command line as: a public client,
	// which has no secret, since a program on somebody's machine keeps none.
	// It is not the client of [Config.ClientId], whose secret is this
	// server's.
	ClientId string `yaml:"client_id"`

	// Audience is what this deployment's API is called at the issuer, and a
	// token for anything else is refused. It is the name of no client there:
	// an ID token's audience is the client it was issued to, so an API called
	// what a client is would take ID tokens.
	Audience string `yaml:"audience"`

	// Scopes are what the command line asks for. None is payday's own choice.
	// Nothing here is allowed or refused by one: what somebody may call is
	// what roster binds them (D89).
	Scopes []string `yaml:"scopes"`

	// UntypedAccessToken says the issuer types its access tokens `JWT` rather
	// than `at+jwt`, as Hydra does and no setting of Hydra's changes
	// ([authoidc.Config.UntypedAccessToken]). Off unless said, since what then
	// tells an access token from an ID token is the audience.
	UntypedAccessToken bool `yaml:"untyped_access_token"`
}

// On says whether a terminal signs in through the issuer here. Any word of the
// block is the whole of it asked for, so that one half written is refused
// ([Config.terminal]) rather than read as none.
func (t Terminal) On() bool {
	return t.ClientId != "" || t.Audience != "" || len(t.Scopes) > 0 || t.UntypedAccessToken
}

// TerminalWay is what this deployment says of signing a terminal in to it,
// which `loft auth login` asks before it does (payday's `authoidc.TerminalWay`):
// the issuer and the command line's client there, so that a person's machine is
// configured with the deployment's address and nothing else. The zero one for a
// deployment with no block, whose terminals are approved at the app.
func (c Config) TerminalWay() authoidc.TerminalWay {
	if !c.Terminal.On() {
		return authoidc.TerminalWay{}
	}
	return authoidc.TerminalWay{Issuer: c.Issuer, ClientId: c.Terminal.ClientId, Audience: c.Terminal.Audience, Scopes: c.Terminal.Scopes}
}

// terminal refuses a block that could not work, or would take a token it
// should not.
func (c Config) terminal() error {
	t := c.Terminal
	switch {
	case !t.On():
		return nil
	case !c.On():
		return errors.New("auth.sso.terminal: with no auth.sso.issuer there is nothing to sign a terminal in through")
	case t.ClientId == "":
		return errors.New("auth.sso.terminal.client_id: the issuer has to know the command line as something")
	case t.ClientId == c.ClientId:
		return errors.New("auth.sso.terminal.client_id: is auth.sso.client_id, whose secret is this server's; a command line is a public client of its own")
	case t.Audience == "":
		return errors.New("auth.sso.terminal.audience: a token has to be for this deployment's API, which has to be called something")
	case slices.Contains([]string{c.ClientId, t.ClientId}, t.Audience):
		return errors.New("auth.sso.terminal.audience: is a client's id, so an ID token would be read as an access token; call the API something no client is called, such as urn:example:loft:api")
	}
	return nil
}

// What a token that verified is refused with, in the words its caller is told.
const (
	// errOver is roster's word: nobody there, or suspended, erased or signed
	// out everywhere since the token was issued. Which one is the log's.
	errOver = auth.Refusal("this sign-in is over: sign in again")
	// errEnded is a membership ended here. The browser is what takes one up
	// again, so it says so: signing the terminal in again alone gets a token
	// refused the same.
	errEnded = auth.Refusal("your membership here was ended: sign in to Loft in a browser once, then sign the terminal in again")
	// errClient is a token the issuer gave some other client of its own.
	errClient = auth.Refusal("this token was not issued to loft's command line")
)

// Tokens reads the issuer's access tokens for [Config.Terminal], as the member
// each names; nil when a deployment has no such block.
//
// `held` is what a session is held to on every call ([session.Store.People]),
// and `db` where a membership ended here is read.
//
// Nothing is asked of the issuer until a token comes, so that one that is down
// is not a deployment that does not start.
func (rp *Rp) Tokens(ctx context.Context, held session.Held, db *ent.Client) (auth.Handler, error) {
	if !rp.c.Terminal.On() {
		return nil, nil
	}

	t := &tokens{rp: rp, held: held, db: db}
	h, err := authoidc.New(ctx, authoidc.Config{
		Issuer:             rp.c.Issuer,
		Audience:           rp.c.Terminal.Audience,
		UntypedAccessToken: rp.c.Terminal.UntypedAccessToken,
		Lazy:               true,
		Claims:             t.claims,
	})
	if err != nil {
		return nil, fmt.Errorf("auth.sso.terminal: %w", err)
	}
	return h, nil
}

// tokens is who a verified access token is here.
type tokens struct {
	rp   *Rp
	held session.Held
	db   *ent.Client
	seen seen
}

// claims is the member a token names. payday has verified the token by now: its
// signature, issuer, audience, end, and that it is an access token.
//
// What it answers with is told to the caller as a session's refusals are:
// a sign-in that is over is Unauthenticated, somebody with no role of Loft's
// PermissionDenied ([tenancy.ErrNoRole], a status already), and a roster that
// could not be asked Unavailable, which sends nobody to sign in again. A
// closed workspace is the resolver's to refuse (`cmd.Resolver`), for a session
// and for this alike.
func (t *tokens) claims(ctx context.Context, v *oidc.IDToken) (auth.Identity, error) {
	a, err := authoidc.ReadAccess(v, t.rp.c.Terminal.Audience)
	if err != nil {
		return auth.Identity{}, err
	}
	// The issuer has other clients, and any of them it lets ask for this
	// audience gets a token this deployment's would otherwise be.
	if a.ClientId != t.rp.c.Terminal.ClientId {
		return auth.Identity{}, fmt.Errorf("%w: it was issued to %q", errClient, a.ClientId)
	}
	member, err := pdid.Parse(a.Subject)
	if err != nil {
		return auth.Identity{}, fmt.Errorf("%w: %q is not roster's identifier", errOver, a.Subject)
	}

	// On every call, as a session is ([session.Store.Get]), and before
	// anything is written for them: when the token was issued stands for when
	// a session began.
	//
	// What that gives up: a session begun before roster signed somebody out
	// everywhere never works again, while a terminal whose refresh token the
	// issuer still takes gets a new token, issued after, and that one passes.
	// What ends such a terminal is the issuer revoking the grant, or the
	// refresh token running out. The token carries nothing to hold it to
	// instead: Hydra writes no `auth_time` in an access token.
	switch err := t.held.Held(ctx, member, a.DateIssued); {
	case errors.Is(err, identity.ErrRefused):
		// Said and not wrapped: roster's error is a status, whose words the
		// caller would be told in place of these.
		return auth.Identity{}, fmt.Errorf("%w: %v", errOver, err)
	case err != nil:
		return auth.Identity{}, fmt.Errorf("%w: %w", auth.ErrUnavailable, err)
	}

	if err := t.ended(ctx, member); err != nil {
		return auth.Identity{}, err
	}

	k := token{id: a.Id, subject: a.Subject}
	if !t.seen.has(k) {
		if err := t.enter(ctx, a.Subject); err != nil {
			return auth.Identity{}, err
		}
		t.seen.put(k, a.DateExpired)
	}

	return auth.Identity{Id: member.String(), Grant: frame.Whole(), DateExpired: a.DateExpired}, nil
}

// enter is a token's first call here, which is what the callback is to a
// browser: whoever it names is made a member, if they never were one.
//
// Once for a token and not at every call, because it asks roster three things
// and may write rows, and what it finds out is held to otherwise from then on:
// what somebody may call by the gate, that they are good by [session.Held], and
// that they are a member still by [tokens.ended]. A session asks it once too,
// as it begins.
func (t *tokens) enter(ctx context.Context, sub string) error {
	switch _, err := t.rp.member(ctx, sub, t.rp.members.Enter); {
	case errors.Is(err, errNobody):
		return fmt.Errorf("%w: %v", errOver, err)
	case errors.Is(err, tenancy.ErrEnded):
		// Ended since [tokens.ended] was asked.
		return errEnded
	case errors.Is(err, tenancy.ErrNoRole):
		return err
	case err != nil:
		return fmt.Errorf("%w: %w", auth.ErrUnavailable, err)
	}
	return nil
}

// ended refuses somebody whose membership ended here, however new their token
// is: the callback takes one up again (D88), and a token does not (D97). A
// terminal renews its token with nobody there, so taken up by one, whoever was
// ended would be back within the hour for a terminal left running, which is
// nobody's decision; at a browser, it is a person asking to come in.
//
// On every call, for the sentence: the resolver finds no such member either,
// and says only that it does not know who is asking.
func (t *tokens) ended(ctx context.Context, member pdid.Id) error {
	ended, err := t.db.Holder.Query().Where(holder.Id(member.Uuid()), holder.DateErasedNotNil()).Exist(ctx)
	switch {
	case err != nil:
		return fmt.Errorf("%w: %w", auth.ErrUnavailable, err)
	case ended:
		return errEnded
	}
	return nil
}

// token is one access token: its `jti`, and beside it who it names, so that an
// issuer that gave one identifier to two would still have each looked up.
type token struct{ id, subject string }

// seen is the tokens whose members have been looked up, each until it runs out.
//
// In memory, and each process its own: a process that has not met a token looks
// its member up again, which finds what the first made. Only a token the issuer
// signed for this client is ever put in it, so nobody grows it by sending
// things.
type seen struct {
	mu    sync.Mutex
	until map[token]time.Time
	swept time.Time
}

func (s *seen) has(k token) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	_, ok := s.until[k]
	return ok
}

func (s *seen) put(k token, until time.Time) {
	now := time.Now()
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.until == nil {
		s.until = map[token]time.Time{}
	}
	if now.Sub(s.swept) > time.Minute {
		for k, v := range s.until {
			if v.Before(now) {
				delete(s.until, k)
			}
		}
		s.swept = now
	}
	s.until[k] = until
}
