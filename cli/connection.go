package cli

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"

	"github.com/lesomnus/payday/pdcmd"
	"github.com/lesomnus/roster/authcmd"
	"github.com/lesomnus/roster/signin"
	"github.com/lesomnus/roster/terminal"
	"github.com/lesomnus/xli/cfg"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/status"

	"github.com/lesomnus/loft/server/operator"
	"github.com/lesomnus/loft/server/policy"
)

// Where the terminal's commands go, and who they go as (design 9.16, D75): a
// connection, which the command line, the environment or the client's own
// file names. The connection decides the actor -- the same command, on a
// person's connection, is what that person may do through the app's policy
// and wall, and on an operator's, the operator's work at the entry point.

// Kind is what a connection is.
type Kind string

const (
	// Person is a person's: the app's public address. Who it is signed in as
	// is kept beside the file ([chosen.kept]), by `loft auth login`.
	Person Kind = "person"

	// Operator is an operator's: the entry point's address (`loft-admin
	// serve`, D74), and a reference to the key it is opened with.
	Operator Kind = "operator"
)

// Connection is one, as the client's file keeps it.
type Connection struct {
	Kind Kind   `json:"kind"`
	Url  string `json:"url"`

	// Ca is a file of the certificate authorities `Url` is believed by, in
	// PEM, beside the system's own: a deployment whose certificate its own CA
	// signed (`server.tls`). Empty is the system's alone.
	Ca string `json:"ca,omitempty"`

	// Key is an operator's: where their key is -- `env:NAME` or `file:PATH`
	// -- and never the key: that is in no file this keeps, no shell's history
	// and no process list. A person's connection has none.
	Key string `json:"key,omitempty"`
}

// connections is the client's file: every connection by its name, and the
// one a command uses when it is told none.
type connections struct {
	Current     string                 `json:"current,omitempty"`
	Connections map[string]*Connection `json:"connections,omitempty"`
}

// defaultEntryPoint is where `loft-admin serve` listens when nothing says
// otherwise (`admin.addr`).
const defaultEntryPoint = "http://127.0.0.1:8081"

// TerminalReads is what the terminal reads of the environment itself, under
// the deployment's prefix and beside its configuration: which connection, the
// entry point's, a script's token, and the client's own file. A loader told of them takes none
// of them for a typo of its own.
var TerminalReads = cfg.Reads("CLIENT_CONFIG", "CONNECTION", "ADMIN_URL", "ADMIN_KEY", "TOKEN")

var (
	errNoConnection = errors.New("no connection: `loft auth login --url <the app's address>`, or for one command --url with a token in LOFT_TOKEN, or the entry point's with --url and --key (LOFT_ADMIN_URL, LOFT_ADMIN_KEY)")
	errLiteralKey   = errors.New("a key is named by reference -- env:NAME or file:PATH -- and never written out, so that it is in no file, shell history or process list")
)

// clientConfigPath is where the connections are kept: `LOFT_CLIENT_CONFIG`,
// or the user's configuration directory.
func clientConfigPath() (string, error) {
	if v := os.Getenv("LOFT_CLIENT_CONFIG"); v != "" {
		return v, nil
	}
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, "loft", "client.json"), nil
}

// loadConnections reads the client's file: none there is none kept.
func loadConnections() (*connections, error) {
	cs := &connections{Connections: map[string]*Connection{}}
	p, err := clientConfigPath()
	if err != nil {
		return nil, err
	}
	b, err := os.ReadFile(p)
	if errors.Is(err, os.ErrNotExist) {
		return cs, nil
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, cs); err != nil {
		return nil, fmt.Errorf("%s: %w", p, err)
	}
	if cs.Connections == nil {
		cs.Connections = map[string]*Connection{}
	}
	for name, c := range cs.Connections {
		if c != nil && c.Kind == Person {
			// The session a terminal kept here before D98: it is no
			// credential now, and is out of the file when it is next written.
			c.Key = ""
		}
		if err := c.valid(); err != nil {
			return nil, fmt.Errorf("%s: connection %q: %w", p, name, err)
		}
	}
	return cs, nil
}

// save writes the file readable by its owner alone, as the sign-ins beside it
// are.
func (cs *connections) save() error {
	p, err := clientConfigPath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o700); err != nil {
		return err
	}
	b, err := json.MarshalIndent(cs, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(p, append(b, '\n'), 0o600)
}

// names is the connections' names, in order.
func (cs *connections) names() []string {
	out := make([]string, 0, len(cs.Connections))
	for name := range cs.Connections {
		out = append(out, name)
	}
	slices.Sort(out)
	return out
}

// valid refuses a connection of no kind, or an operator's that holds a key.
func (c *Connection) valid() error {
	if c == nil {
		return errors.New("says nothing")
	}
	switch c.Kind {
	case Person:
	case Operator:
		if !isKeyRef(c.Key) {
			return errLiteralKey
		}
	default:
		return fmt.Errorf("kind %q: a person's or an operator's", c.Kind)
	}
	if _, err := url.Parse(c.Url); err != nil || c.Url == "" {
		return fmt.Errorf("url %q: %v", c.Url, err)
	}
	return nil
}

// isKeyRef is whether `v` names where a key is rather than being one.
func isKeyRef(v string) bool {
	name, ok := strings.CutPrefix(v, "env:")
	if !ok {
		name, ok = strings.CutPrefix(v, "file:")
	}
	return ok && strings.TrimSpace(name) != ""
}

// keyOf is the key a reference names.
func keyOf(ref string) (string, error) {
	switch {
	case strings.HasPrefix(ref, "env:"):
		v := strings.TrimSpace(os.Getenv(ref[len("env:"):]))
		if v == "" {
			return "", fmt.Errorf("%s: not set", ref)
		}
		return v, nil
	case strings.HasPrefix(ref, "file:"):
		b, err := os.ReadFile(ref[len("file:"):])
		if err != nil {
			return "", err
		}
		v := strings.TrimSpace(string(b))
		if v == "" {
			return "", fmt.Errorf("%s: empty", ref)
		}
		return v, nil
	}
	return "", errLiteralKey
}

// Choice is what the command line said of the connection to use.
type Choice struct {
	// Name is `--connection`: one the file keeps.
	Name string
	// Url and Key are `--url` and `--key`, for this command alone: the
	// operator's entry point, or with no key the app's, as whoever the token
	// in LOFT_TOKEN is.
	Url, Key string
}

type choiceKey struct{}

// withChoice is `ctx` carrying what the command line said.
func withChoice(ctx context.Context, c Choice) context.Context {
	return context.WithValue(ctx, choiceKey{}, c)
}

func choiceOf(ctx context.Context) Choice {
	c, _ := ctx.Value(choiceKey{}).(Choice)
	return c
}

// chosen is the connection a command uses, and the name it is kept by --
// empty for one the command line or the environment made for the call.
type chosen struct {
	Name string
	*Connection
}

// choose is the connection a command uses: what the command line names, or
// else what the environment does, or else the file's current one --
// `--connection` and `--key`, then LOFT_CONNECTION and LOFT_ADMIN_KEY, then
// `current`. Two named at one level are refused: which was meant is not
// this to guess.
func (cs *connections) choose(flags Choice, env func(string) string) (chosen, error) {
	named := func(name, by string) (chosen, error) {
		c, ok := cs.Connections[name]
		if !ok {
			return chosen{}, fmt.Errorf("%s: no connection %q (`loft auth list`)", by, name)
		}
		return chosen{Name: name, Connection: c}, nil
	}
	adhoc := func(u, key, by string) (chosen, error) {
		if !isKeyRef(key) {
			return chosen{}, fmt.Errorf("%s: %w", by, errLiteralKey)
		}
		if u == "" {
			u = env("LOFT_ADMIN_URL")
		}
		if u == "" {
			u = defaultEntryPoint
		}
		if _, err := url.Parse(u); err != nil {
			return chosen{}, fmt.Errorf("the entry point %q: %w", u, err)
		}
		return chosen{Connection: &Connection{Kind: Operator, Url: strings.TrimSuffix(u, "/"), Key: key}}, nil
	}

	switch {
	case flags.Name != "" && flags.Key != "":
		return chosen{}, errors.New("--connection or --key, not both")
	case flags.Key != "":
		return adhoc(flags.Url, flags.Key, "--key")
	case flags.Url != "" && flags.Name != "":
		return chosen{}, errors.New("--connection or --url, not both")
	case flags.Url != "" && env("LOFT_ADMIN_KEY") != "":
		return adhoc(flags.Url, env("LOFT_ADMIN_KEY"), "LOFT_ADMIN_KEY")
	case flags.Url != "" && strings.TrimSpace(env(tokenEnv)) != "":
		c := &Connection{Kind: Person, Url: strings.TrimSuffix(flags.Url, "/")}
		return chosen{Connection: c}, c.valid()
	case flags.Url != "":
		return chosen{}, errors.New("--url is for this command alone, and names nobody: the operator's entry point with --key, or the app's with a token in LOFT_TOKEN; or --connection")
	case flags.Name != "":
		return named(flags.Name, "--connection")
	}

	name, key := env("LOFT_CONNECTION"), env("LOFT_ADMIN_KEY")
	switch {
	case name != "" && key != "":
		return chosen{}, errors.New("LOFT_CONNECTION or LOFT_ADMIN_KEY, not both")
	case key != "":
		return adhoc("", key, "LOFT_ADMIN_KEY")
	case name != "":
		return named(name, "LOFT_CONNECTION")
	}

	if cs.Current != "" {
		return named(cs.Current, "current")
	}
	return chosen{}, errNoConnection
}

// chooseFor is the connection the command running on `ctx` uses, with the
// file it was chosen from. A connection for the command alone is no file's:
// a script that names the entry point and where its key is reads none, and a
// file that does not read is no reason to refuse it.
func chooseFor(ctx context.Context) (*connections, chosen, error) {
	cs, err := loadConnections()
	if err != nil {
		none := &connections{Connections: map[string]*Connection{}}
		if c, aerr := none.choose(choiceOf(ctx), os.Getenv); aerr == nil && c.Name == "" {
			return none, c, nil
		}
		return nil, chosen{}, err
	}
	c, err := cs.choose(choiceOf(ctx), os.Getenv)
	return cs, c, err
}

// personFor is the connection the command running on `ctx` uses, which has
// to be a person's: a command that is a person's -- their session, an
// assistant speaking as them -- has no operator's to be.
func personFor(ctx context.Context, what string) (*connections, chosen, error) {
	cs, c, err := chooseFor(ctx)
	if err != nil {
		return nil, chosen{}, err
	}
	if c.Kind != Person {
		return nil, chosen{}, fmt.Errorf("%s is a person's, and this is an operator's connection: use a person's (`loft auth switch`, --connection)", what)
	}
	return cs, c, nil
}

// kept is where a person's sign-in is kept: beside the client's file, in files
// of the connection's own. By a digest of its name, which may hold what a
// file's may not, and be another's where a file system does not tell case.
func (c chosen) kept() (string, error) {
	p, err := clientConfigPath()
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256([]byte(c.Name))
	return filepath.Join(p+".sign-ins", hex.EncodeToString(sum[:16])), nil
}

// files are what is kept of a sign-in here: one that was made, a token, one
// begun and not approved yet, and what two commands wait on each other by.
func (c chosen) files() []string {
	p, err := c.kept()
	if err != nil {
		return nil
	}
	vs, _ := os.ReadDir(filepath.Dir(p))
	out := []string{}
	for _, v := range vs {
		if strings.HasPrefix(v.Name(), filepath.Base(p)+".") {
			out = append(out, filepath.Join(filepath.Dir(p), v.Name()))
		}
	}
	return out
}

// holds is whether any of them is a sign-in's: a lock stays, and holds nothing.
func (c chosen) holds() bool {
	return slices.ContainsFunc(c.files(), func(p string) bool { return !strings.HasSuffix(p, ".lock") })
}

// forget removes what signing out left.
func (c chosen) forget() {
	for _, p := range c.files() {
		_ = os.Remove(p)
	}
}

// auth is how a person is signed in on this connection (D98): the token in
// LOFT_TOKEN, or one kept, or a sign-in. A connection for one command alone
// keeps nothing, and is the token's.
func (c chosen) auth() (*authcmd.Auth, error) {
	a := &authcmd.Auth{Env: tokenEnv, Who: c.who, MethodSets: map[string][]string{"read": policy.Reads()}}
	if c.Name == "" {
		return a, nil
	}
	p, err := c.kept()
	if err != nil {
		return nil, err
	}
	client, err := c.client()
	if err != nil {
		return nil, err
	}
	if a.SignIn, err = signin.New(signin.Config{Server: c.Url, File: p + ".json", Http: client}); err != nil {
		return nil, err
	}
	a.TokenFile = p + ".token"
	return a, nil
}

// allow is the methods the sign-in in use was narrowed to
// (`loft auth login --allow`): none for one that was not, and for a token made
// elsewhere, whose own list only the server knows.
func (c chosen) allow() ([]string, error) {
	a, err := c.auth()
	if err != nil {
		return nil, err
	}
	from, err := a.Login().Source()
	if err != nil || from != pdcmd.SourceSignIn {
		return nil, err
	}
	st, err := a.SignIn.State()
	if errors.Is(err, signin.ErrNotSignedIn) {
		return nil, errNoLogin
	}
	return st.Allow, err
}

// dial is a connection to where `c` goes, as who `c` is: a person's with
// their sign-in, in the workspace the deployment serves (D85), and an
// operator's with their key, who names the workspace in each command.
func (c chosen) dial() (*connectConn, error) {
	switch c.Kind {
	case Person:
		a, err := c.auth()
		if err != nil {
			return nil, err
		}
		return c.dialAs(a.Credentials())
	case Operator:
		conn, err := c.open()
		if err != nil {
			return nil, err
		}
		key, err := keyOf(c.Key)
		if err != nil {
			return nil, fmt.Errorf("the operator's key: %w", err)
		}
		conn.header.Set("Authorization", "Bearer "+key)
		return conn, nil
	}
	return nil, fmt.Errorf("a connection of kind %q", c.Kind)
}

// dialAs is a connection to where `c` goes as whoever `cred` is, asked for as
// each call begins, since a sign-in is renewed by the asking. It is sent
// nowhere it could be read on the way, as gRPC would have it.
func (c *Connection) dialAs(cred credentials.PerRPCCredentials) (*connectConn, error) {
	if u, err := url.Parse(c.Url); err != nil || !terminal.Private(u) {
		return nil, fmt.Errorf("%s: a person's address is https; http is taken for this machine alone", c.Url)
	}
	conn, err := c.open()
	if err != nil {
		return nil, err
	}
	conn.cred = cred
	return conn, nil
}

// open is a connection to where `c` goes, as nobody yet.
func (c *Connection) open() (*connectConn, error) {
	client, err := c.client()
	if err != nil {
		return nil, err
	}
	h := http.Header{}
	h.Set("User-Agent", "loft-cli")
	return &connectConn{base: strings.TrimSuffix(c.Url, "/"), client: client, header: h, kind: c.Kind}, nil
}

// client is what a connection's calls are made with: one that believes the
// connection's own authorities beside the system's. Their file is read each
// time, as a key's is, so that a CA renewed in its file is the one asked.
func (c *Connection) client() (*http.Client, error) {
	if c.Ca == "" {
		return &http.Client{}, nil
	}
	pem, err := os.ReadFile(c.Ca)
	if err != nil {
		return nil, fmt.Errorf("the connection's CA: %w", err)
	}
	t, err := believing(pem)
	if err != nil {
		return nil, fmt.Errorf("the connection's CA: %s %w", c.Ca, err)
	}
	return &http.Client{Transport: t}, nil
}

// transports is the transport of each set of authorities a connection of this
// process has named, by the digest of their PEM.
var transports = struct {
	sync.Mutex
	of map[[sha256.Size]byte]*http.Transport
}{of: map[[sha256.Size]byte]*http.Transport{}}

// believing is the transport that believes the authorities in `pem` beside the
// system's: one for all the calls that believe the same, so that they reuse
// its connections as those with no CA of their own reuse
// [http.DefaultTransport]'s. A sign-in waits on its approval, and `loft mcp`
// calls for as long as its assistant is open. It is of what a file holds and
// never of its path:
// another CA in the file is another transport, with no connection that the one
// before it vouched for.
func believing(pem []byte) (*http.Transport, error) {
	transports.Lock()
	defer transports.Unlock()
	k := sha256.Sum256(pem)
	if t, ok := transports.of[k]; ok {
		return t, nil
	}
	roots, err := x509.SystemCertPool()
	if err != nil {
		roots = x509.NewCertPool()
	}
	if !roots.AppendCertsFromPEM(pem) {
		return nil, errors.New("holds no certificate in PEM")
	}
	t := http.DefaultTransport.(*http.Transport).Clone()
	t.TLSClientConfig = &tls.Config{RootCAs: roots, MinVersion: tls.VersionTLS12}
	transports.of[k] = t
	return t, nil
}

// operatorOnly is whether `method` is the operator's alone: what the entry
// point serves ([operator.Table]) and no role of a workspace is given
// ([policy.Grantable]) -- the operator's own services, and an entity's methods
// only an operator calls, as a workspace's contracts and legal holds are
// written. A command that calls nothing else says it is the operator's.
func operatorOnly(method string) bool {
	_, served := operator.Table[method]
	return served && !policy.Grantable(method)
}

// refusal is what a refusal of `method` says on a connection of `kind` when
// the call went to the other kind (design 9.16): which one it wants, in place
// of what the server that was asked could say of a method it does not serve,
// or serves nobody. What is the operator's alone is served at the entry point
// alone ([operatorOnly]), and the entry point serves its table and nothing
// else ([operator.Table]): an entity's method that both serve is either
// kind's, and its refusal is the server's own.
func refusal(kind Kind, method string, err error) error {
	st, ok := status.FromError(err)
	if err == nil || !ok {
		return err
	}
	switch st.Code() {
	case codes.Unimplemented, codes.PermissionDenied:
	default:
		return err
	}
	var says string
	_, served := operator.Table[method]
	switch {
	case kind == Person && operatorOnly(method):
		says = fmt.Sprintf("%s is the operator's, and this is a person's connection: use an operator's (--key, or `loft auth add`)", method)
	case kind == Operator && !served:
		says = fmt.Sprintf("%s is a person's, and this is an operator's connection: use a person's (--connection, or `loft auth switch`)", method)
	default:
		return err
	}
	p := st.Proto()
	p.Message = says
	return status.FromProto(p).Err()
}

// hostOf is what a connection to `u` is called when it is given no name.
func hostOf(u string) string {
	if p, err := url.Parse(u); err == nil && p.Host != "" {
		return p.Host
	}
	return u
}
