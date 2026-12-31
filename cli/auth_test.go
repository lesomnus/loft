package cli_test

import (
	"encoding/pem"
	"fmt"
	"io"
	"log"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/lesomnus/xli"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"github.com/lesomnus/loft/cli"
	entaudit "github.com/lesomnus/loft/internal/ent/audit"
	"github.com/lesomnus/loft/server/admin"
	"github.com/lesomnus/loft/server/operator"
)

// operatorKey is alice's, at the entry point [served.entryPoint] serves.
const operatorKey = "an-operators-key-long-enough-to-be-one"

// entryPoint is the deployment's entry point (`loft-admin serve`, D74), which
// alice holds a key to, over HTTP as `loft` reaches it.
func (s *served) entryPoint() string {
	s.t.Helper()
	ops, err := admin.Operators(map[string]string{"alice": operatorKey})
	s.x.NoError(err)
	h, err := admin.Routes{S: s.s, C: s.c, Operators: ops}.Handler(s.t.Context())
	s.x.NoError(err)
	srv := httptest.NewServer(h)
	s.t.Cleanup(srv.Close)
	return srv.URL
}

// keyFile is a file holding alice's key, as an operator keeps one.
func keyFile(t *testing.T) string {
	t.Helper()
	p := filepath.Join(t.TempDir(), "alice.key")
	require.NoError(t, os.WriteFile(p, []byte(operatorKey+"\n"), 0o600))
	return p
}

// fails is the error a command ends with, which it has to end with one.
func fails(t *testing.T, k *xli.Command, args ...string) error {
	t.Helper()
	k.Writer = io.Discard
	err := k.Run(t.Context(), args)
	require.Error(t, err, strings.Join(args, " "))
	return err
}

// TestAnOperatorKeepsWhereTheirKeyIs (D75): `loft auth add --key` asks the entry
// point who the key is before it keeps anything, and keeps where the key is and
// never the key -- refused written out, and refused when the entry point does
// not know it. Kept beside a person's, either is the one in use as
// `loft auth switch` says; what is a person's is refused on the operator's, and
// signing in and out are among it.
func TestAnOperatorKeepsWhereTheirKeyIs(t *testing.T) {
	s := serve(t)
	x := s.x
	ep := s.entryPoint()
	file := keyFile(t)
	conf := os.Getenv("LOFT_CLIENT_CONFIG")
	t.Setenv("LOFT_TEST_NOBODYS_KEY", "nobody-holds-this-key-of-a-good-length")

	x.ErrorContains(fails(t, cli.NewCmdAuth(), "add", "--url", ep, "--key", operatorKey, "ops"), "by reference")
	x.ErrorContains(fails(t, cli.NewCmdAuth(), "add", "app"), "which deployment")
	err := fails(t, cli.NewCmdAuth(), "add", "--url", ep, "--key", "env:LOFT_TEST_NOBODYS_KEY", "ops")
	x.Equal(codes.Unauthenticated, status.Code(err), "a key the entry point does not know")
	_, err = os.Stat(conf)
	x.ErrorIs(err, os.ErrNotExist, "nothing was kept")

	out := run(t, cli.NewCmdAuth(), "add", "--url", ep, "--key", "file:"+file, "ops")
	x.Equal("alice, an operator, at "+ep+"\nusing ops, operator at "+ep+"\n", out)
	x.NotContains(clientFile(t), operatorKey, "where the key is, and never the key")
	x.Equal(fmt.Sprintf("alice, an operator (%s), at %s\n", operator.Id("alice"), ep), run(t, cli.NewCmdAuth(), "whoami"))
	x.Contains(run(t, root(), "call", "loft.OperatorTrailService.Owed"), "{", "the operator's own methods, as the operator")

	// A person's beside it, the one in use once it is signed in.
	s.signIn("owner")
	person := strings.TrimPrefix(s.url, "http://")
	x.Equal(fmt.Sprintf("* %s\tperson\t%s\n  ops\toperator\t%s\n", person, s.url, ep), run(t, cli.NewCmdAuth(), "list"))
	x.ErrorContains(fails(t, cli.NewCmdAuth(), "whoami"), "`loft auth status`")
	x.ErrorContains(fails(t, cli.NewCmdAuth(), "add", "--url", ep, "--key", "file:"+file, person), "is a connection already")
	x.ErrorContains(fails(t, cli.NewCmdAuth(), "add", "--url", s.url, "ops"), "is a connection already")

	x.Equal("using ops, operator at "+ep+"\n", run(t, cli.NewCmdAuth(), "switch", "ops"))
	x.Contains(run(t, cli.NewCmdAuth(), "whoami"), "alice, an operator")
	x.ErrorContains(fails(t, cli.NewCmdAuth(), "switch", "nowhere"), `no connection "nowhere"`)

	// What is a person's has no operator's to be: an assistant speaking as
	// them, and signing in and out.
	x.Contains(s.assistant().refused("whoami", nil), "this is an operator's connection")
	for _, v := range []string{"status", "logout"} {
		x.ErrorContains(fails(t, cli.NewCmdAuth(), v), "this is an operator's connection", v)
	}
	x.ErrorContains(fails(t, cli.NewCmdAuth(), "login", "--device"), "an operator's")

	// The key is read where it is, each call: one moved is none.
	x.NoError(os.Rename(file, file+".moved"))
	x.ErrorContains(fails(t, cli.NewCmdAuth(), "whoami"), "the operator's key")
	x.NoError(os.Rename(file+".moved", file))

	// Forgotten: the key is the deployment's (`admin.keys`), and only the
	// connection goes. A person's is signed out before it is, or its sign-in
	// would be left good with nothing that names it.
	x.Equal("forgot ops\n", run(t, cli.NewCmdAuth(), "remove", "ops"))
	x.Equal(fmt.Sprintf("  %s\tperson\t%s\n", person, s.url), run(t, cli.NewCmdAuth(), "list"))
	x.ErrorContains(fails(t, cli.NewCmdAuth(), "whoami"), "no connection")
	x.ErrorContains(fails(t, cli.NewCmdAuth(), "remove", person), "is signed in")
	x.Equal("signed out\n", run(t, root(), "--connection", person, "auth", "logout"))
	x.Equal("forgot "+person+"\n", run(t, cli.NewCmdAuth(), "remove", person))
	x.Equal("none: `loft auth login --url https://loft.example`\n", run(t, cli.NewCmdAuth(), "list"))
}

// TestATerminalIsToldTheDeploymentsCa: an address whose certificate a CA of
// the deployment's own signed (`server.tls`) is one the system does not know,
// and is refused until the terminal is told the CA (`loft auth login --ca`).
// The connection keeps where it is, so the sign-in and an RPC after it believe
// it, and signing in again with no address does too.
func TestATerminalIsToldTheDeploymentsCa(t *testing.T) {
	s := serve(t)
	x := s.x
	srv := httptest.NewUnstartedServer(s.h)
	srv.Config.ErrorLog = log.New(io.Discard, "", 0)
	srv.StartTLS()
	t.Cleanup(srv.Close)

	dir := t.TempDir()
	ca := filepath.Join(dir, "ca.pem")
	x.NoError(os.WriteFile(ca, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: srv.Certificate().Raw}), 0o600))
	empty := filepath.Join(dir, "empty.pem")
	x.NoError(os.WriteFile(empty, []byte("no certificate\n"), 0o600))

	x.ErrorContains(fails(t, cli.NewCmdAuth(), "login", "--url", srv.URL, "--device"), "certificate")
	x.ErrorContains(fails(t, cli.NewCmdAuth(), "login", "--url", srv.URL, "--device", "--ca", filepath.Join(dir, "none.pem")), "the connection's CA")
	x.ErrorContains(fails(t, cli.NewCmdAuth(), "login", "--url", srv.URL, "--device", "--ca", empty), "holds no certificate")
	_, err := os.Stat(os.Getenv("LOFT_CLIENT_CONFIG"))
	x.ErrorIs(err, os.ErrNotExist, "a sign-in that failed keeps no connection")

	s.is.SignInAs(s.who("owner").String())
	login := func(args ...string) {
		s.is.ApproveAfter(1)
		_, errs, err := ranAs(t, cli.NewCmdAuth(), append([]string{"login", "--device"}, args...)...)
		x.NoError(err, errs)
	}
	// Named from where the terminal is, and read from anywhere after.
	t.Chdir(dir)
	login("--url", srv.URL, "--ca", "ca.pem")
	t.Chdir(t.TempDir())
	x.Contains(run(t, cli.NewCmdAuth(), "status"), "owner")
	x.Contains(run(t, root(), "call", "loft.PartyService.Me"), "owner")
	var me struct{ Login string }
	s.assistant().call("whoami", nil, &me)
	x.Equal("owner", me.Login)

	login()
	x.Contains(run(t, root(), "call", "loft.PartyService.Me"), "owner")
}

// TestACommandIsToldItsConnection (D75): the command line's, or else the
// environment's, or else the one in use -- and an operator's for the command
// alone, with no file at all, which is how a script or CI asks the entry point.
func TestACommandIsToldItsConnection(t *testing.T) {
	s := serve(t)
	x := s.x
	ep := s.entryPoint()
	file := keyFile(t)
	conf := os.Getenv("LOFT_CLIENT_CONFIG")

	x.Contains(run(t, root(), "--url", ep, "--key", "file:"+file, "auth", "whoami"), "alice, an operator")
	_, err := os.Stat(conf)
	x.ErrorIs(err, os.ErrNotExist, "a connection for the command alone is kept nowhere")
	x.ErrorContains(fails(t, root(), "--url", ep, "--key", "file:"+file, "auth", "logout"), "this is an operator's connection")
	x.ErrorContains(fails(t, root(), "--url", ep, "--key", operatorKey, "auth", "whoami"), "by reference")
	x.ErrorContains(fails(t, root(), "--url", ep, "auth", "whoami"), "names nobody")
	x.ErrorContains(fails(t, root(), "auth", "whoami"), "no connection")

	x.NoError(os.WriteFile(conf, []byte(`not a file this reads`), 0o600))
	x.Contains(run(t, root(), "--url", ep, "--key", "file:"+file, "auth", "whoami"), "alice, an operator", "a connection for the command alone reads no file")
	x.ErrorContains(fails(t, root(), "auth", "whoami"), conf, "and one that is the file's says it does not read")
	x.NoError(os.Remove(conf))

	t.Setenv("LOFT_ADMIN_URL", ep)
	t.Setenv("LOFT_ADMIN_KEY", "file:"+file)
	x.Contains(run(t, root(), "auth", "whoami"), "alice, an operator", "the environment's")

	s.signIn("owner")
	person := strings.TrimPrefix(s.url, "http://")
	x.Contains(run(t, root(), "auth", "whoami"), "alice, an operator", "the environment's over the one in use")
	t.Setenv("LOFT_ADMIN_KEY", "")
	x.Contains(run(t, root(), "auth", "status"), "owner", "the one in use")

	t.Setenv("LOFT_CONNECTION", person)
	x.Contains(run(t, root(), "--key", "file:"+file, "auth", "whoami"), "alice, an operator", "the command line's over the environment's")
	x.ErrorContains(fails(t, root(), "--connection", person, "--key", "file:"+file, "auth", "whoami"), "not both")
	t.Setenv("LOFT_ADMIN_KEY", "file:"+file)
	x.ErrorContains(fails(t, root(), "auth", "whoami"), "not both")
	t.Setenv("LOFT_ADMIN_KEY", "")
	t.Setenv("LOFT_CONNECTION", "nowhere")
	x.ErrorContains(fails(t, root(), "auth", "whoami"), `LOFT_CONNECTION: no connection "nowhere"`)
	x.Contains(run(t, root(), "--connection", person, "auth", "status"), "owner")
}

// TestACallOfTheOtherKindSaysWhichConnectionItWants (design 9.16): the
// operator's own methods asked on a person's connection -- and an entity's no
// role is given, as a workspace's closing is (D83) -- and a person's asked on
// an operator's, are refused with the code the server answered and the
// connection they want -- a call and a stream alike. An entity's method the
// entry point serves and a role is given is either kind's, and its refusal is
// the server's own.
func TestACallOfTheOtherKindSaysWhichConnectionItWants(t *testing.T) {
	s := serve(t)
	x := s.x
	ep := s.entryPoint()
	file := keyFile(t)

	s.signIn("kim")
	err := fails(t, root(), "call", "loft.OperatorTrailService.Owed")
	x.Equal(codes.Unimplemented, status.Code(err))
	x.ErrorContains(err, "/loft.OperatorTrailService/Owed is the operator's, and this is a person's connection: use an operator's (--key")
	err = fails(t, root(), "call", "loft.TenantService.Close", `{}`)
	x.Equal(codes.PermissionDenied, status.Code(err))
	x.ErrorContains(err, "/loft.TenantService/Close is the operator's, and this is a person's connection: use an operator's (--key")
	err = fails(t, root(), "call", "loft.HolderService.List", `{}`)
	x.Equal(codes.PermissionDenied, status.Code(err), "kim is a member, who reads nobody's membership: %v", err)
	x.NotContains(err.Error(), "connection", "either kind's, refused as kim")

	t.Setenv("LOFT_ADMIN_URL", ep)
	t.Setenv("LOFT_ADMIN_KEY", "file:"+file)
	err = fails(t, root(), "asset", "ls")
	x.Equal(codes.Unimplemented, status.Code(err), "a service the entry point does not have")
	x.ErrorContains(err, "/loft.AssetService/List is a person's, and this is an operator's connection: use a person's (--connection")
	err = fails(t, root(), "asset", "watch")
	x.Equal(codes.Unimplemented, status.Code(err), "a stream")
	x.ErrorContains(err, "/loft.AssetService/Watch is a person's, and this is an operator's connection")
	err = fails(t, root(), "call", "loft.TenantService.Configure", `{}`)
	x.Equal(codes.PermissionDenied, status.Code(err), "a method of a service it has, which its table does not name")
	x.ErrorContains(err, "/loft.TenantService/Configure is a person's, and this is an operator's connection")

	x.Contains(run(t, root(), "call", "loft.OperatorTrailService.Owed"), "{", "the operator's own")
	x.Contains(run(t, root(), "tenant", "ls"), "@acme\t", "an entity's the entry point serves, as the operator")
}

// TestAReasonIsKeptOnWhatACommandWrites: `--reason` is of any command and
// not of a download alone -- what a change writes says it on each of its
// lines of the trail (payday#429) -- and one too long to keep is refused
// before anything is written.
func TestAReasonIsKeptOnWhatACommandWrites(t *testing.T) {
	s := serve(t)
	x := s.x
	s.signIn("owner")
	lines := func() int {
		n, err := s.s.Ent.Audit.Query().Count(t.Context())
		x.NoError(err)
		return n
	}

	run(t, root(), "--reason", "분기 정리", "asset", "add", `{"name": "노트북"}`)
	n, err := s.s.Ent.Audit.Query().Where(entaudit.Reason("분기 정리")).Count(t.Context())
	x.NoError(err)
	x.Positive(n, "the trail does not say why")

	before := lines()
	err = fails(t, root(), "--reason", strings.Repeat("가", 400), "asset", "add", `{"name": "프린터"}`)
	x.Equal(codes.InvalidArgument, status.Code(err), "%v", err)
	x.Equal(before, lines(), "a refused command wrote")
}
