package cli

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/lesomnus/payday/pdcmd"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/roster/authcmd"
	"github.com/lesomnus/xli"
	"github.com/lesomnus/xli/arg"
	"github.com/lesomnus/xli/flg"
	"google.golang.org/grpc/credentials"

	app "github.com/lesomnus/loft"
)

// NewCmdAuth is `loft auth`: a person's signing in, out, and as whom, which
// are roster's commands (`authcmd`, D98), and beside them the connections this
// terminal keeps -- a person's, or an operator's (design 9.16, D75) -- of which
// each person's has a sign-in of its own.
func NewCmdAuth() *xli.Command {
	auth := authcmd.NewCmdAuth(authOf)
	auth.Brief = "sign in and out, and the connections this terminal keeps -- a person's, or an operator's"
	atUrl(auth.Commands.Get("login"))
	auth.Commands = append(auth.Commands,
		newCmdAuthAdd(),
		newCmdAuthRemove(),
		newCmdAuthWhoami(),
		newCmdAuthList(),
		newCmdAuthSwitch(),
	)
	auth.Handler = xli.RequireSubcommand()
	return auth
}

// tokenEnv is the variable a person's commands are sent with the token of, over
// whatever sign-in is kept: a script's key (`LOFT_TOKEN`).
const tokenEnv = "LOFT_TOKEN"

// signingInto is the connection a `login` is of, which [authOf] finds once
// roster's command has read its own flags, and [atUrl] keeps after.
type signingInto struct {
	cs *connections
	chosen
}

type signingKey struct{}

// unreached is what a command exits with that had no answer yet ([pdcmd.ExitCode]).
const unreached = 7

// atUrl puts where the app is on roster's `login`, and keeps the connection it
// signed in: a sign-in is of one deployment, and which is what a terminal knows
// that roster does not.
func atUrl(login *xli.Command) {
	login.Flags = append(login.Flags,
		&flg.String{Name: "url", Brief: "the app's address, e.g. https://loft.example, which is kept as a connection named by its host and made the one in use; the connection in use when left out"},
		&flg.String{Name: "ca", Brief: "a file of the CA the address's certificate is signed by, in PEM, for one the system does not know; kept with the connection"},
	)
	run := login.Handler
	login.Handler = xli.Handle(func(ctx context.Context, self *xli.Command, next xli.Next) error {
		into := &signingInto{}
		err := run.Handle(context.WithValue(ctx, signingKey{}, into), self, next)
		if into.Connection == nil {
			return err
		}
		if err != nil {
			// Exit 7 is a sign-in that is still to be approved, or one the
			// server could not be asked about: both are kept, and gone on with
			// here (`--wait`, `auth status`). Anything else signed nobody in,
			// and leaves the connections as they were.
			if pdcmd.ExitCode(err) != unreached || !into.holds() {
				return err
			}
		}
		into.cs.Connections[into.Name] = into.Connection
		into.cs.Current = into.Name
		return errors.Join(err, into.cs.save())
	})
}

// authOf is the connection in use as roster's commands have it: where its
// server is, and where its sign-in is kept.
func authOf(ctx context.Context) (*authcmd.Auth, error) {
	self := xli.From(ctx)
	into, login := ctx.Value(signingKey{}).(*signingInto)
	if login {
		cs, c, err := signInto(ctx, flag(self, "url"), flag(self, "ca"))
		if err != nil {
			return nil, err
		}
		into.cs, into.chosen = cs, c
		return c.auth()
	}

	_, c, err := chooseFor(ctx)
	if errors.Is(err, errNoConnection) && os.Getenv(tokenEnv) == "" {
		// Nobody is signed in anywhere, which `status` and `logout` say
		// themselves.
		return &authcmd.Auth{}, nil
	}
	if err != nil {
		return nil, err
	}
	if c.Kind == Operator {
		return nil, fmt.Errorf("%s is a person's, and this is an operator's connection, which is its key: `loft auth whoami` says whose, and `loft auth remove` forgets it", called(self))
	}
	return c.auth()
}

// signInto is the connection a sign-in is made for: the one at `at`, kept or
// new, or the one in use where no address is given.
func signInto(ctx context.Context, at, ca string) (*connections, chosen, error) {
	no := chosen{}
	cs, err := loadConnections()
	if err != nil {
		return nil, no, err
	}
	c := no
	if at = strings.TrimSuffix(strings.TrimSpace(at), "/"); at == "" {
		c, err = cs.choose(choiceOf(ctx), os.Getenv)
		switch {
		case errors.Is(err, errNoConnection):
			return nil, no, errors.New("which deployment: --url https://loft.example")
		case err != nil:
			return nil, no, err
		case c.Kind == Operator:
			return nil, no, errors.New("the connection in use is an operator's, which is its key: --url https://loft.example, or a person's by --connection")
		case c.Name == "":
			return nil, no, errors.New("--url goes with the command that signs in: `loft auth login --url https://loft.example`")
		}
	} else if c, err = cs.at(at, choiceOf(ctx).Name); err != nil {
		return nil, no, err
	}

	// A copy: what is kept is as it was until the sign-in is made.
	v := *c.Connection
	c.Connection = &v
	if ca != "" {
		// Read from wherever a command is run.
		if v.Ca, err = filepath.Abs(ca); err != nil {
			return nil, no, fmt.Errorf("--ca: %w", err)
		}
	}
	return cs, c, nil
}

// at is the person's connection to an address: the one called `named` where it
// is given, or else one that is kept, or else a new one called by its host.
func (cs *connections) at(u, named string) (chosen, error) {
	if named == "" {
		if c, ok := cs.Connections[cs.Current]; ok && c.Kind == Person && c.Url == u {
			return chosen{Name: cs.Current, Connection: c}, nil
		}
		for _, name := range cs.names() {
			if c := cs.Connections[name]; c.Kind == Person && c.Url == u {
				return chosen{Name: name, Connection: c}, nil
			}
		}
		named = hostOf(u)
	}
	if c, ok := cs.Connections[named]; ok {
		if c.Kind != Person || c.Url != u {
			return chosen{}, fmt.Errorf("%q is another connection, %s at %s: `loft auth add --url %s NAME`, and sign in with `loft --connection NAME auth login`", named, c.Kind, c.Url, u)
		}
		return chosen{Name: named, Connection: c}, nil
	}
	c := &Connection{Kind: Person, Url: u}
	if err := c.valid(); err != nil {
		return chosen{}, err
	}
	return chosen{Name: named, Connection: c}, nil
}

// who is what the app calls whoever a credential is, asked of the connection:
// their name in the workspace the deployment serves.
func (c *Connection) who(ctx context.Context, cred credentials.PerRPCCredentials) (string, error) {
	conn, err := c.dialAs(cred)
	if err != nil {
		return "", err
	}
	me, err := app.NewPartyServiceClient(conn).Me(ctx, &app.PartyMeRequest{})
	if err != nil {
		return "", err
	}
	return fmt.Sprintf("%s, in @%s", me.GetHolder().GetAlias(), me.GetTenant().GetAlias()), nil
}

// newCmdAuthAdd is `loft auth add`: a connection kept by a name of its own, and
// made the one commands use. A person's is where the app is, and is signed in
// with `loft auth login`; an operator's is the entry point and where their key
// is, which the entry point is asked who it is before it is kept.
func newCmdAuthAdd() *xli.Command {
	return &xli.Command{
		Name:  "add",
		Brief: "keep a connection by a name: the app's, to sign in to, or with --key an operator's, to the entry point",
		Args:  arg.Args{&arg.String{Name: "CONNECTION", Brief: "what it is called"}},
		Flags: flg.Flags{
			&flg.String{Name: "url", Brief: "the app's address, e.g. https://loft.example, or with --key the entry point's; http://127.0.0.1:8081 for an operator's left out"},
			&flg.String{Name: "key", Brief: "an operator's: where the key is, env:NAME or file:PATH, never the key"},
			&flg.String{Name: "ca", Brief: "a file of the CA the address's certificate is signed by, in PEM, for one the system does not know"},
		},
		Handler: xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
			name, _ := arg.Get[string](self, "CONNECTION")
			if name = strings.TrimSpace(name); name == "" {
				return errors.New("CONNECTION: what it is called")
			}
			c := &Connection{Kind: Person, Url: strings.TrimSuffix(strings.TrimSpace(flag(self, "url")), "/"), Key: flag(self, "key")}
			if c.Key != "" {
				c.Kind = Operator
				if c.Url == "" {
					c.Url = defaultEntryPoint
				}
			}
			if c.Url == "" {
				return errors.New("which deployment: --url https://loft.example")
			}
			if err := c.valid(); err != nil {
				return err
			}
			if ca := flag(self, "ca"); ca != "" {
				// Kept, and read from wherever a command is run.
				v, err := filepath.Abs(ca)
				if err != nil {
					return fmt.Errorf("--ca: %w", err)
				}
				c.Ca = v
			}
			cs, err := loadConnections()
			if err != nil {
				return err
			}
			// The name is where its sign-in is kept too, so another deployment
			// is another connection.
			if was, ok := cs.Connections[name]; ok && (was.Kind != c.Kind || was.Url != c.Url) {
				return fmt.Errorf("%q is a connection already, %s at %s: another name, or `loft auth remove %s` first", name, was.Kind, was.Url, name)
			}
			if c.Kind == Operator {
				who, err := whoOperator(ctx, c)
				if err != nil {
					return err
				}
				self.Printf("%s, an operator, at %s\n", who.GetName(), c.Url)
			}
			cs.Connections[name] = c
			cs.Current = name
			if err := cs.save(); err != nil {
				return err
			}
			self.Printf("using %s, %s at %s\n", name, c.Kind, c.Url)
			return next(ctx)
		}),
	}
}

// newCmdAuthRemove is `loft auth remove`: a connection forgotten. A person's
// is signed out first, which ends the sign-in where it was made; an operator's
// key is `admin.keys`'s, and nothing here ends it.
func newCmdAuthRemove() *xli.Command {
	return &xli.Command{
		Name:  "remove",
		Brief: "forget a connection; a person's is signed out first (`loft auth logout`)",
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
			if c.Kind == Person && (chosen{Name: named, Connection: c}).holds() {
				return fmt.Errorf("%q is signed in: `loft --connection %s auth logout` first", named, named)
			}
			if c.Kind == Person {
				(chosen{Name: named, Connection: c}).forget()
			}
			delete(cs.Connections, named)
			if cs.Current == named {
				cs.Current = ""
			}
			if err := cs.save(); err != nil {
				return err
			}
			self.Printf("forgot %s\n", named)
			return next(ctx)
		}),
	}
}

// whoOperator is who the entry point says the key of `c` is, refused when it
// is nobody's.
func whoOperator(ctx context.Context, c *Connection) (*app.OperatorAuthWhoamiResponse, error) {
	conn, err := (chosen{Connection: c}).dial()
	if err != nil {
		return nil, err
	}
	return app.NewOperatorAuthServiceClient(conn).Whoami(ctx, &app.OperatorAuthWhoamiRequest{})
}

// newCmdAuthWhoami is `loft auth whoami`: the operator the entry point says the
// key of the connection in use is. Who a person is, `loft auth status` says.
func newCmdAuthWhoami() *xli.Command {
	return &xli.Command{
		Name:  "whoami",
		Brief: "the operator the key of the connection in use is; a person's is `loft auth status`",
		Handler: xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
			_, c, err := chooseFor(ctx)
			if err != nil {
				return err
			}
			if c.Kind != Operator {
				return errors.New("this is a person's connection: `loft auth status` says who is signed in")
			}
			who, err := whoOperator(ctx, c.Connection)
			if err != nil {
				return err
			}
			id, _ := pdid.From(who.GetId())
			self.Printf("%s, an operator (%s), at %s\n", who.GetName(), id, c.Url)
			return next(ctx)
		}),
	}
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
				self.Printf("none: `loft auth login --url https://loft.example`\n")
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
