package cli

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"path/filepath"
	"strings"

	"github.com/lesomnus/payday/auth"
	"github.com/lesomnus/payday/auth/authoidc"
	"github.com/lesomnus/payday/pdcmd"
	"github.com/lesomnus/xli"
	"github.com/lesomnus/xli/flg"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/status"
)

// A person's sign-in through the deployment's issuer (D97). It is payday's
// (`pdcmd.Login`), with its flags, its words and its exit codes, so that
// somebody who has signed in to one of these command lines knows this one.
// What is Loft's is which deployment, which of several connections, and that a
// deployment that names no issuer signs a terminal in by approving it.

// loginFileOf is the file the login of the connection `name` is kept in, for
// the client's file `client`: one for each, since a login is an issuer's and a
// client's and says nothing of the deployment it was made for. With one for
// all, a deployment that named another's issuer and client would be sent the
// login made for the other.
//
// By a digest, because a name is anything -- `localhost:8080`, two that differ
// in case alone -- and a file's name is not. In a directory beside the client's
// file and called after it, which payday holds to its owner alone.
func loginFileOf(client, name string) string {
	sum := sha256.Sum256([]byte(name))
	return filepath.Join(client+".logins", hex.EncodeToString(sum[:16])+".json")
}

// private is an address a token may be sent to: HTTPS, or HTTP at this machine
// by its own number, which is what payday holds an issuer to as well.
func private(address string) bool {
	u, err := url.Parse(address)
	if err != nil {
		return false
	}
	ip := net.ParseIP(u.Hostname())
	return u.Scheme == "https" || u.Scheme == "http" && ip != nil && ip.IsLoopback()
}

// terminal is the issuer's sign-in this connection keeps. The issuer is asked
// with the connection's own authorities, as the deployment is: one with a CA of
// its own has its issuer behind the same one, as a rule.
func (c *Connection) terminal() (*authoidc.Terminal, error) {
	client, err := c.client()
	if err != nil {
		return nil, err
	}
	return authoidc.NewTerminal(c.Way.Config(c.file), authoidc.WithTerminalClient(client))
}

// token is what a call of a person's asks its access token of, and nil for a
// connection that is a session's.
func (c *Connection) token() (func(ctx context.Context) (string, error), error) {
	if c.bearer == nil && c.Way == nil {
		return nil, nil
	}
	if !private(c.Url) {
		return nil, fmt.Errorf("%s: a token is sent over HTTPS, or to this machine by its number (http://127.0.0.1), and this is neither", c.Url)
	}
	if c.bearer != nil {
		return c.bearer, nil
	}
	t, err := c.terminal()
	if err != nil {
		return nil, err
	}
	return func(ctx context.Context) (string, error) {
		if _, err := t.State(); err != nil && !errors.Is(err, authoidc.ErrNotSignedIn) {
			return "", err
		}
		v, err := t.Token(ctx)
		switch {
		case errors.Is(err, authoidc.ErrNotSignedIn):
			return "", signedOut("the sign-in to " + c.Url + " is over: `loft auth login --url " + c.Url + "`")
		case err != nil:
			// The file is sound, so it is the issuer that did not renew it: one
			// to come back after, as a deployment that is down is.
			return "", status.Error(codes.Unavailable, err.Error())
		}
		return v, nil
	}, nil
}

// signingIn is what one run of `loft auth login` or `logout` is about, decided
// before payday's command is handed the rest: the connection, or why there is
// none. The error goes with it rather than ending the command here, so that
// `--json` answers that too.
type signingIn struct {
	name string
	c    *Connection
	err  error
}

type signingInKey struct{}

func (v signingIn) into(ctx context.Context) context.Context {
	return context.WithValue(ctx, signingInKey{}, v)
}

// loginOf is how the connection being signed in to, or out of, is signed in.
func loginOf(ctx context.Context) (*pdcmd.Login, error) {
	v, ok := ctx.Value(signingInKey{}).(signingIn)
	switch {
	case !ok:
		return nil, errors.New("no connection to sign in to")
	case v.err != nil:
		return nil, v.err
	}
	t, err := v.c.terminal()
	if err != nil {
		return nil, err
	}
	return &pdcmd.Login{Terminal: t, Env: tokenEnv, Who: v.taken}, nil
}

// taken asks the deployment who has just signed in, and keeps the connection
// once it says: an issuer signs in whoever it knows, and the deployment refuses
// somebody with no role of Loft's, and somebody whose membership ended here. An
// error undoes the sign-in, which is why the connection is kept here and not
// after.
func (v signingIn) taken(ctx context.Context, cred credentials.PerRPCCredentials) (string, error) {
	asking := *v.c
	asking.bearer = func(ctx context.Context) (string, error) {
		md, err := cred.GetRequestMetadata(ctx)
		return strings.TrimPrefix(md[auth.Header], auth.BearerScheme+" "), err
	}
	var me sessionSaid
	if _, err := asking.do(ctx, http.MethodGet, "/session", nil, &me); err != nil {
		return "", err
	}
	if err := keep(ctx, v.name, v.c); err != nil {
		return "", err
	}
	return fmt.Sprintf("%s, in @%s", me.Login, me.Workspace.Alias), nil
}

// keep makes `c` the connection called `name`, and the one commands use; what
// was signed in by that name another way is ended, as far as whoever holds it
// answers. The file is read again: signing in waited for a person, and another
// command may have written it meanwhile.
func keep(ctx context.Context, name string, c *Connection) error {
	cs, err := loadConnections()
	if err != nil {
		return err
	}
	was := cs.Connections[name]
	cs.Connections[name], cs.Current, cs.Begun = c, name, nil
	if err := cs.save(); err != nil {
		return err
	}
	switch {
	case was == nil || was.Kind != Person:
	case was.Way != nil && c.Way == nil:
		if t, err := was.terminal(); err == nil {
			_, _ = t.Logout(ctx)
		}
	case was.Key != "" && c.Way != nil:
		_, _ = was.do(ctx, http.MethodDelete, "/session", nil, nil)
	}
	return nil
}

// destination is where a sign-in goes, and what its connection is called: what
// the command line says; or for `--wait` the sign-in `--no-wait` began; or
// signing in again, the connection in use, where it is and by its name, when it
// is of the kind asked for.
func destination(ctx context.Context, self *xli.Command, cs *connections, kind Kind) (name string, c *Connection, err error) {
	base := strings.TrimSuffix(strings.TrimSpace(flag(self, "url")), "/")
	name = flag(self, "name")
	ca := flag(self, "ca")
	if ca != "" {
		// Kept, and read from wherever a command is run.
		if ca, err = filepath.Abs(ca); err != nil {
			return "", nil, fmt.Errorf("--ca: %w", err)
		}
	}
	again := func(n, u, a string) {
		base = u
		if name == "" {
			name = n
		}
		if ca == "" {
			ca = a
		}
	}
	if base == "" && kind == Person && cs.Begun != nil && waits(self) {
		again(cs.Begun.Name, cs.Begun.Url, cs.Begun.Ca)
	}
	if base == "" {
		if c, err := cs.choose(choiceOf(ctx), envNoToken); err == nil && c.Name != "" && c.Kind == kind {
			again(c.Name, c.Url, c.Ca)
		}
	}
	if base == "" && kind == Operator {
		base = defaultEntryPoint
	}
	if base == "" {
		return "", nil, errors.New("which deployment: --url https://loft.example")
	}
	if _, err := url.Parse(base); err != nil {
		return "", nil, fmt.Errorf("--url: %w", err)
	}
	if name == "" {
		name = hostOf(base)
	}
	if was, ok := cs.Connections[name]; ok && was.Kind != kind {
		return "", nil, fmt.Errorf("%q is a connection of another kind (%s): --name another", name, was.Kind)
	}
	return name, &Connection{Kind: kind, Url: base, Ca: ca}, nil
}

func waits(self *xli.Command) bool {
	n := 0
	return flg.VisitP(self, "wait", &n)
}

func on(self *xli.Command, name string) bool {
	v, _ := flg.Find[bool](self, name)
	return v
}

// approvedOnly are the words of payday's `login` that signing in by being
// approved has no meaning for: it is one run, that ends when somebody answered.
func (v *signingIn) approvedOnly(self *xli.Command, why string) error {
	for _, name := range []string{"no-wait", "json"} {
		if on(self, name) {
			return &xli.UsageError{Cmd: self, Err: fmt.Errorf("--%s: %s, by one run that waits to be answered: leave it out", name, why)}
		}
	}
	if waits(self) {
		return &xli.UsageError{Cmd: self, Err: fmt.Errorf("--wait: %s, by one run that waits to be answered: leave it out", why)}
	}
	return nil
}

// person decides how a person signs in to `c`, and answers whether it is by
// being approved at the app; otherwise it is through the issuer, or refused by
// `v.err`.
//
// By being approved: where the deployment names no issuer for it, which is what
// it was everywhere before; for `--allow`, everywhere, since nothing narrows an
// issuer's token to some methods, and one that did would have to be believed of
// the program holding it; and at an address in the clear, where no token is
// sent.
func (v *signingIn) person(ctx context.Context, self *xli.Command, cs *connections, allow []string) (approved bool) {
	usage := func(format string, vs ...any) error {
		return &xli.UsageError{Cmd: self, Err: fmt.Errorf(format, vs...)}
	}
	switch {
	case v.err != nil:
		return false
	case flag(self, "key") != "":
		v.err = errors.New("--key opens the operator's entry point: with --operator")
		return false
	case on(self, "with-token"):
		v.err = usage("--with-token: a connection keeps no token made elsewhere; %s sends one with the commands it is set for", tokenEnv)
		return false
	case tokenGiven() != "":
		v.err = usage("the commands are sent with the token in %s, whoever signs in here; unset it to sign in", tokenEnv)
		return false
	case len(allow) > 0:
		v.err = v.approvedOnly(self, "--allow is approved in the app")
		return v.err == nil
	case !private(v.c.Url):
		v.err = v.approvedOnly(self, "at an address that is not HTTPS a terminal is approved in the app")
		return v.err == nil
	}

	client, err := v.c.client()
	if err != nil {
		v.err = err
		return false
	}
	way, err := authoidc.AskTerminalWay(ctx, client, v.c.Url)
	switch {
	case errors.Is(err, authoidc.ErrNoTerminalWay):
		v.err = v.approvedOnly(self, "this deployment names no issuer for a terminal, which is approved in the app")
		return v.err == nil
	case err != nil:
		v.err = err
		return false
	}

	file, err := clientConfigPath()
	if err != nil {
		v.err = err
		return false
	}
	// A login of an issuer the deployment has moved away from is told to that
	// one while its file is still there: the new one is written over it.
	if was := cs.Connections[v.name]; was != nil && was.Way != nil && (was.Way.Issuer != way.Issuer || was.Way.ClientId != way.ClientId) {
		if t, err := was.terminal(); err == nil {
			if _, err := t.State(); err == nil {
				_, _ = t.Logout(ctx)
			}
		}
	}
	v.c.Way, v.c.file = &way, loginFileOf(file, v.name)
	if on(self, "no-wait") || waits(self) {
		cs.Begun = &begun{Name: v.name, Url: v.c.Url, Ca: v.c.Ca}
		v.err = cs.save()
	}
	return false
}
