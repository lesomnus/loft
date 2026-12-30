package cli

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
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

	"github.com/lesomnus/payday/auth/authoidc"
	"github.com/lesomnus/xli/cfg"
	"google.golang.org/grpc/codes"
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
	// Person is a person's: the app's public address, and how this terminal
	// signed in there (`loft auth login`) -- through the deployment's issuer,
	// or with the session a person signed in there approved for it.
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

	// Way is a person's sign-in through the deployment's issuer: what the
	// deployment said of it as they signed in, kept so that signing out is
	// told to the issuer while the deployment is down. The login itself is in
	// a file of this connection's own (`login.go`), which is what payday
	// renews and locks, and not in this one.
	Way *authoidc.TerminalWay `json:"way,omitempty"`

	// Cookie and Key are a session somebody approved: the cookie it is carried
	// in, and the key this terminal made up, which is the session. An
	// operator's Key is where their key is -- `env:NAME` or `file:PATH` --
	// and never the key: that is in no file this keeps, no shell's history
	// and no process list.
	Cookie string `json:"cookie,omitempty"`
	Key    string `json:"key,omitempty"`

	// file is where the login of [Connection.Way] is kept.
	file string
	// bearer is a token to call with ahead of what is kept: `LOFT_TOKEN`'s, or
	// a sign-in's that the deployment has not taken yet.
	bearer func(ctx context.Context) (string, error)
}

// connections is the client's file: every connection by its name, and the
// one a command uses when it is told none.
type connections struct {
	Current     string                 `json:"current,omitempty"`
	Connections map[string]*Connection `json:"connections,omitempty"`

	// Begun is a sign-in `--no-wait` began, for `--wait` to finish: which
	// connection it is to be. It is not one yet, so nothing uses it, and the
	// one in use stays in use.
	Begun *begun `json:"begun,omitempty"`
}

type begun struct {
	Name string `json:"name"`
	Url  string `json:"url"`
	Ca   string `json:"ca,omitempty"`
}

// defaultEntryPoint is where `loft-admin serve` listens when nothing says
// otherwise (`admin.addr`).
const defaultEntryPoint = "http://127.0.0.1:8081"

// TerminalReads is what the terminal reads of the environment itself, under
// the deployment's prefix and beside its configuration: which connection, the
// entry point's, a person's token, and the client's own file. A loader told of
// them takes none of them for a typo of its own.
var TerminalReads = cfg.Reads("CLIENT_CONFIG", "CONNECTION", "ADMIN_URL", "ADMIN_KEY", "TOKEN")

// tokenEnv names the variable a person's access token is read from, ahead of
// what their connection keeps: for automation, which has nobody to sign in. An
// operator's connection is opened with its key and reads none.
const tokenEnv = "LOFT_TOKEN"

// envNoToken is the environment to a command that is about what is kept, and not
// about calling: signing in and out.
func envNoToken(name string) string {
	if name == tokenEnv {
		return ""
	}
	return os.Getenv(name)
}

func tokenGiven() string { return strings.TrimSpace(os.Getenv(tokenEnv)) }

var (
	errNoConnection error = signedOut("no connection: `loft auth login --url <the app's address>`, or the entry point's with --url and --key (LOFT_ADMIN_URL, LOFT_ADMIN_KEY)")
	errLiteralKey         = errors.New("a key is named by reference -- env:NAME or file:PATH -- and never written out, so that it is in no file, shell history or process list")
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
		if err := c.valid(); err != nil {
			return nil, fmt.Errorf("%s: connection %q: %w", p, name, err)
		}
		if c.Way != nil {
			c.file = loginFileOf(p, name)
		}
	}
	return cs, nil
}

// save writes the file readable by its owner alone: a person's connection
// holds a session.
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

// forget takes the connection `name` out of the file.
func (cs *connections) forget(name string) error {
	delete(cs.Connections, name)
	if cs.Current == name {
		cs.Current = ""
	}
	return cs.save()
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

// valid refuses a connection of no kind, an operator's that holds a key, and a
// person's signed in both ways or through an issuer it does not name.
func (c *Connection) valid() error {
	switch c.Kind {
	case Person:
		if c.Way != nil && (c.Way.Issuer == "" || c.Way.ClientId == "" || c.Key != "") {
			return errors.New("a sign-in through an issuer names the issuer and the client, and holds no session's key: `loft auth login` again")
		}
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
	// Url and Key are `--url` and `--key`: the operator's entry point, for
	// this command alone.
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
	case flags.Url != "" && env(tokenEnv) != "" && env("LOFT_ADMIN_KEY") == "":
		// A person's token and where it is for, for this command alone: a
		// machine nobody signed in on keeps no connection to name.
		if _, err := url.Parse(flags.Url); err != nil {
			return chosen{}, fmt.Errorf("--url: %w", err)
		}
		return chosen{Connection: &Connection{Kind: Person, Url: strings.TrimSuffix(flags.Url, "/")}}, nil
	case flags.Url != "":
		return chosen{}, errors.New("--url names the operator's entry point: give --key too, or --connection; or with a person's token in LOFT_TOKEN, the app's address")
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
			return none, c.withToken(), nil
		}
		return nil, chosen{}, err
	}
	c, err := cs.choose(choiceOf(ctx), os.Getenv)
	if err != nil {
		return cs, c, err
	}
	return cs, c.withToken(), nil
}

// withToken is the connection called with the token in the environment, when
// there is one and it is a person's: whoever set it for a command meant that
// command, whatever is signed in here. Signing out asks for the connection
// itself, since what it ends is what is kept.
func (c chosen) withToken() chosen {
	v := tokenGiven()
	if v == "" || c.Connection == nil || c.Kind != Person {
		return c
	}
	with := *c.Connection
	with.bearer = func(context.Context) (string, error) { return v, nil }
	return chosen{Name: c.Name, Connection: &with}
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

// dial is a connection to where `c` goes, as who `c` is: a person's with
// their session, in the workspace the deployment serves (D85), and an
// operator's with their key, who names the workspace in each command.
func (c *Connection) dial() (*connectConn, error) {
	client, err := c.client()
	if err != nil {
		return nil, err
	}
	h := http.Header{}
	h.Set("User-Agent", "loft-cli")
	var token func(context.Context) (string, error)
	switch c.Kind {
	case Person:
		if token, err = c.token(); err != nil {
			return nil, err
		}
		if token == nil {
			h.Set("Cookie", c.Cookie+"="+c.Key)
		}
	case Operator:
		key, err := keyOf(c.Key)
		if err != nil {
			return nil, fmt.Errorf("the operator's key: %w", err)
		}
		h.Set("Authorization", "Bearer "+key)
	default:
		return nil, fmt.Errorf("a connection of kind %q", c.Kind)
	}
	return &connectConn{base: strings.TrimSuffix(c.Url, "/"), client: client, header: h, token: token, kind: c.Kind}, nil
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
// [http.DefaultTransport]'s. A sign-in polls, and `loft mcp` calls for as long
// as its assistant is open. It is of what a file holds and never of its path:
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

// signedIn is whether a person's connection has something to call with: a
// token given, a login of the issuer's, or a session. A login that is there and
// does not read is one: the call says what is wrong with it, where "not signed
// in" would have somebody sign in over it.
func (c *Connection) signedIn() bool {
	switch {
	case c.Kind != Person || c.Url == "":
		return false
	case c.bearer != nil:
		return true
	case c.Way != nil:
		t, err := c.terminal()
		if err != nil {
			return true
		}
		_, err = t.State()
		return !errors.Is(err, authoidc.ErrNotSignedIn)
	}
	return c.Key != ""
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
		says = fmt.Sprintf("%s is the operator's, and this is a person's connection: use an operator's (--key, or `loft auth login --operator`)", method)
	case kind == Operator && !served:
		says = fmt.Sprintf("%s is a person's, and this is an operator's connection: use a person's (--connection, or `loft auth switch`)", method)
	default:
		return err
	}
	p := st.Proto()
	p.Message = says
	return status.FromProto(p).Err()
}

// signedInFor is [personFor], refused when nobody is signed in on it.
func signedInFor(ctx context.Context, what string) (*connections, chosen, error) {
	cs, c, err := personFor(ctx, what)
	if err != nil {
		return nil, chosen{}, err
	}
	if !c.signedIn() {
		return nil, chosen{}, errNoLogin
	}
	return cs, c, nil
}

// hostOf is what a connection to `u` is called when it is given no name.
func hostOf(u string) string {
	if p, err := url.Parse(u); err == nil && p.Host != "" {
		return p.Host
	}
	return u
}
