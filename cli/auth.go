package cli

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"os"
	"runtime"
	"strings"
	"time"

	"github.com/lesomnus/payday/pdcmd"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/xli"
	"github.com/lesomnus/xli/arg"
	"github.com/lesomnus/xli/flg"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/server/clilogin"
)

// NewCmdAuth is `loft auth`: the connections this terminal keeps, a person's
// or an operator's, and who each is (design 9.16, D75).
func NewCmdAuth() *xli.Command {
	return &xli.Command{
		Name:  "auth",
		Brief: "the connections this terminal keeps -- a person's, or an operator's -- and who each is",
		Commands: xli.Commands{
			newCmdAuthLogin(),
			newCmdAuthLogout(),
			newCmdAuthWhoami(),
			newCmdAuthList(),
			newCmdAuthSwitch(),
		},
		Handler: xli.RequireSubcommand(),
	}
}

// newCmdAuthLogin is `loft auth login`: a connection kept, and made the one
// commands use. A person's is payday's `login` through the deployment's issuer
// (`login.go`), or this terminal approved in a browser where they are signed in
// already (`server/clilogin`) where there is no such issuer and for `--allow`;
// an operator's is the entry point and where their key is, which the entry
// point is asked who it is before it is kept.
func newCmdAuthLogin() *xli.Command {
	k := pdcmd.NewCmdLogin(loginOf)
	issuer := k.Handler
	k.Brief = "keep a connection: a person's, signed in through the deployment's issuer, or approved in the app where it names none and with --allow; or with --operator the entry point's and where its key is"
	k.Flags = append(flg.Flags{
		&flg.String{Name: "url", Brief: "the app's address, e.g. https://loft.example, or with --operator the entry point's; the connection in use's when left out, and for an operator's then http://127.0.0.1:8081"},
		&flg.String{Name: "name", Brief: "what the connection is called; the address's host by default"},
		&flg.String{Name: "ca", Brief: "a file of the CA the address's certificate is signed by, in PEM, for one the system does not know; kept with the connection"},
		&flg.Switch{Name: "operator", Brief: "the operator's entry point, opened with --key"},
		&flg.String{Name: "key", Brief: "with --operator, where the key is: env:NAME or file:PATH, never the key"},
		&flg.Strings{Name: "allow", Brief: "a person's, only this method or pattern (/loft.ReservationService/*, /loft.*/Get), again for more; `read` is every method that only reads. Approved in the app whatever the deployment's issuer is, since an issuer's token is not narrowed"},
	}, k.Flags...)
	k.Handler = xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
		cs, err := loadConnections()
		if on(self, "operator") {
			if err != nil {
				return err
			}
			if err := loginOperator(ctx, self, cs); err != nil {
				return err
			}
			return next(ctx)
		}

		v := signingIn{err: err}
		if err == nil {
			v.name, v.c, v.err = destination(ctx, self, cs, Person)
		}
		allow, _ := flg.Find[[]string](self, "allow")
		allow = expand(allow)
		if !v.person(ctx, self, cs, allow) {
			return issuer.Handle(v.into(ctx), self, next)
		}

		c, err := approve(ctx, self, v.c.Url, v.c.Ca, !on(self, "no-browser") && !on(self, "device"), allow)
		if err != nil {
			return err
		}
		if err := keep(ctx, v.name, c); err != nil {
			return err
		}
		var me sessionSaid
		if _, err := c.do(ctx, http.MethodGet, "/session", nil, &me); err == nil {
			self.Printf("signed in as %s, in @%s\n", me.Login, me.Workspace.Alias)
		} else {
			self.Printf("signed in\n")
		}
		return next(ctx)
	})
	return k
}

// loginOperator keeps an operator's connection, once the entry point has said
// whose the key is.
func loginOperator(ctx context.Context, self *xli.Command, cs *connections) error {
	name, c, err := destination(ctx, self, cs, Operator)
	if err != nil {
		return err
	}
	if allow, _ := flg.Find[[]string](self, "allow"); len(allow) > 0 {
		return errors.New("--allow narrows a person's session; an operator's key holds the entry point's table")
	}
	for _, name := range []string{"device", "no-wait", "with-token", "json"} {
		if on(self, name) {
			return &xli.UsageError{Cmd: self, Err: fmt.Errorf("--%s is a person's sign-in's; an operator's connection is opened with --key", name)}
		}
	}
	if waits(self) {
		return &xli.UsageError{Cmd: self, Err: errors.New("--wait is a person's sign-in's; an operator's connection is opened with --key")}
	}
	ref := flag(self, "key")
	if ref == "" {
		return errors.New("--key: where the operator's key is, env:NAME or file:PATH")
	}
	if !isKeyRef(ref) {
		return fmt.Errorf("--key: %w", errLiteralKey)
	}
	c.Key = ref
	who, err := whoOperator(ctx, c)
	if err != nil {
		return err
	}
	self.Printf("signed in as %s, an operator, at %s\n", who.GetName(), c.Url)
	return keep(ctx, name, c)
}

// whoOperator is who the entry point says the key of `c` is, refused when it
// is nobody's.
func whoOperator(ctx context.Context, c *Connection) (*app.OperatorAuthWhoamiResponse, error) {
	conn, err := c.dial()
	if err != nil {
		return nil, err
	}
	return app.NewOperatorAuthServiceClient(conn).Whoami(ctx, &app.OperatorAuthWhoamiRequest{})
}

// approve is a person's session, made up here and approved in a browser:
// the terminal sends only the key's hash, and is the session once somebody
// signed in at the app approves it (D33).
func approve(ctx context.Context, self *xli.Command, base, ca string, browser bool, allow []string) (*Connection, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return nil, err
	}
	key := base64.RawURLEncoding.EncodeToString(raw)
	sum := sha256.Sum256([]byte(key))
	secret := base64.RawURLEncoding.EncodeToString(sum[:])

	host, _ := os.Hostname()
	c := &Connection{Kind: Person, Url: base, Ca: ca}
	var started clilogin.Started
	if _, err := c.do(ctx, http.MethodPost, "/cli/logins", map[string]any{
		"secret": secret,
		"client": fmt.Sprintf("loft CLI on %s (%s/%s)", host, runtime.GOOS, runtime.GOARCH),
		"allow":  allow,
	}, &started); err != nil {
		return nil, err
	}
	if len(allow) > 0 {
		self.Printf("Asking to be allowed only:\n  %s\n\n", strings.Join(allow, "\n  "))
	}
	self.Printf("Open this address signed in, and approve it if it shows %s:\n\n  %s\n\n", started.Code, started.Approve)
	if browser {
		openBrowser(started.Approve)
	}

	every := time.Duration(max(started.Interval, 1)) * time.Second
	for {
		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(every):
		}
		var got struct {
			State string `json:"state"`
		}
		if _, err := c.do(ctx, http.MethodPost, "/cli/logins/"+started.Id+"/poll", map[string]string{"secret": secret}, &got); err != nil {
			return nil, err
		}
		switch got.State {
		case "pending":
			continue
		case "approved":
			c.Cookie, c.Key = started.Cookie, key
			return c, nil
		case "denied":
			return nil, errors.New("turned away in the browser")
		default:
			return nil, errors.New("nobody approved it in time; `loft auth login` again")
		}
	}
}

// newCmdAuthLogout is `loft auth logout`: a connection forgotten, and what a
// person signed in with ended where it lives first -- a session at the app, and
// a login through the issuer there, as payday's `logout` does it and with the
// deployment not asked. An operator's key is `admin.keys`'s, and nothing here
// ends it.
func newCmdAuthLogout() *xli.Command {
	issuer := pdcmd.NewCmdLogout(loginOf).Handler
	return &xli.Command{
		Name:  "logout",
		Brief: "forget a connection, ending a person's sign-in at the app or at the issuer first",
		Args:  arg.Args{&arg.String{Name: "CONNECTION", Brief: "by name; the one in use by default", Optional: true}},
		Handler: xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
			named, _ := arg.Get[string](self, "CONNECTION")
			cs, err := loadConnections()
			if err != nil {
				return err
			}
			c := chosen{Name: named, Connection: cs.Connections[named]}
			if named == "" {
				if c, err = cs.choose(choiceOf(ctx), envNoToken); err != nil {
					return err
				}
				if c.Name == "" {
					return errors.New("nothing to forget: this connection is the command line's, or the environment's")
				}
			} else if c.Connection == nil {
				return fmt.Errorf("no connection %q (`loft auth list`)", named)
			}
			if c.Way != nil {
				return issuer.Handle(signingIn{name: c.Name, c: c.Connection}.into(ctx), self, func(ctx context.Context) error {
					if err := cs.forget(c.Name); err != nil {
						return err
					}
					return next(ctx)
				})
			}
			if c.signedIn() {
				if _, err := c.do(ctx, http.MethodDelete, "/session", nil, nil); err != nil {
					self.Printf("the deployment did not answer (%v); forgotten here anyway\n", err)
				}
			}
			if err := cs.forget(c.Name); err != nil {
				return err
			}
			self.Printf("signed out of %s\n", c.Name)
			return next(ctx)
		}),
	}
}

// newCmdAuthWhoami is `loft auth whoami`: who the connection in use is -- a
// member of the workspace the deployment serves, or the operator the entry
// point says its key is.
func newCmdAuthWhoami() *xli.Command {
	return &xli.Command{
		Name:  "whoami",
		Brief: "who the connection in use is: a member of the deployment's workspace, or the operator its key is",
		Handler: xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
			return whoami(ctx, self)
		}),
	}
}

func whoami(ctx context.Context, self *xli.Command) error {
	_, c, err := chooseFor(ctx)
	if err != nil {
		return err
	}
	if c.Kind == Operator {
		who, err := whoOperator(ctx, c.Connection)
		if err != nil {
			return err
		}
		id, _ := pdid.From(who.GetId())
		self.Printf("%s, an operator (%s), at %s\n", who.GetName(), id, c.Url)
		return nil
	}
	if !c.signedIn() {
		return errNoLogin
	}
	var me sessionSaid
	if _, err := c.do(ctx, http.MethodGet, "/session", nil, &me); err != nil {
		return err
	}
	self.Printf("%s (%s) at %s, in @%s\t%s\n", me.Login, me.Name, c.Url, me.Workspace.Alias, me.Workspace.Name)
	switch {
	case c.bearer != nil:
		self.Printf("  with the token in %s\n", tokenEnv)
	case c.Way != nil:
		self.Printf("  signed in through %s\n", c.Way.Issuer)
	}
	if len(me.Allow) > 0 {
		self.Printf("  allowed only: %s\n", strings.Join(me.Allow, ", "))
	}
	return nil
}

// sessionSaid is what `GET /session` says of a person's session: who they
// are, and the workspace (`session.Answer`).
type sessionSaid struct {
	Id        string   `json:"id"`
	Login     string   `json:"login"`
	Name      string   `json:"name"`
	Allow     []string `json:"allow"`
	Workspace struct {
		Alias string `json:"alias"`
		Name  string `json:"name"`
	} `json:"workspace"`
}

// newCmdAuthList is `loft auth list`: the connections the file keeps, the
// one in use marked.
func newCmdAuthList() *xli.Command {
	return &xli.Command{
		Name:  "list",
		Brief: "the connections this terminal keeps, the one in use marked",
		Handler: xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
			cs, err := loadConnections()
			if err != nil {
				return err
			}
			for _, name := range cs.names() {
				c := cs.Connections[name]
				mark := " "
				if name == cs.Current {
					mark = "*"
				}
				self.Printf("%s %s\t%s\t%s\n", mark, name, c.Kind, c.Url)
			}
			if len(cs.Connections) == 0 {
				self.Printf("none: `loft auth login`\n")
			}
			return next(ctx)
		}),
	}
}

// newCmdAuthSwitch is `loft auth switch`: which connection commands use
// when they are told none.
func newCmdAuthSwitch() *xli.Command {
	return &xli.Command{
		Name:  "switch",
		Brief: "the connection commands use when they are told none",
		Args:  arg.Args{&arg.String{Name: "CONNECTION", Brief: "by name (`loft auth list`)"}},
		Handler: xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
			named, _ := arg.Get[string](self, "CONNECTION")
			cs, err := loadConnections()
			if err != nil {
				return err
			}
			c, ok := cs.Connections[named]
			if !ok {
				return fmt.Errorf("no connection %q (`loft auth list`)", named)
			}
			cs.Current = named
			if err := cs.save(); err != nil {
				return err
			}
			self.Printf("using %s, %s at %s\n", named, c.Kind, c.Url)
			return next(ctx)
		}),
	}
}
