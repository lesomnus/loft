package cli

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"io"
	"log"
	"math/big"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"google.golang.org/genproto/googleapis/rpc/errdetails"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/emptypb"

	app "github.com/lesomnus/loft"
)

func envOf(vs map[string]string) func(string) string {
	return func(k string) string { return vs[k] }
}

// TestAConnectionIsChosenByTheCommandLineThenTheEnvironmentThenTheFile: the
// command line's `--connection` or `--key`, else the environment's
// LOFT_CONNECTION or LOFT_ADMIN_KEY, else the file's current one -- and two
// at one level refused, since which was meant is nobody's to guess.
func TestAConnectionIsChosenByTheCommandLineThenTheEnvironmentThenTheFile(t *testing.T) {
	x := require.New(t)
	cs := &connections{
		Current: "app",
		Connections: map[string]*Connection{
			"app": {Kind: Person, Url: "https://loft.example"},
			"ops": {Kind: Operator, Url: "http://loft-admin:8081", Key: "file:/run/secrets/k"},
		},
	}
	none := envOf(nil)

	c, err := cs.choose(Choice{}, none)
	x.NoError(err)
	x.Equal("app", c.Name, "the file's current one")

	c, err = cs.choose(Choice{Name: "ops"}, envOf(map[string]string{"LOFT_ADMIN_KEY": "env:K", "LOFT_CONNECTION": "app"}))
	x.NoError(err)
	x.Equal("ops", c.Name, "the command line over the environment")

	c, err = cs.choose(Choice{Key: "env:K"}, none)
	x.NoError(err)
	x.Empty(c.Name, "a connection for the command alone")
	x.Equal(Operator, c.Kind)
	x.Equal(defaultEntryPoint, c.Url)
	x.Equal("env:K", c.Key)
	c, err = cs.choose(Choice{Key: "file:/k", Url: "http://admin.internal:8081/"}, envOf(map[string]string{"LOFT_ADMIN_URL": "http://other:1"}))
	x.NoError(err)
	x.Equal("http://admin.internal:8081", c.Url, "--url over LOFT_ADMIN_URL")
	c, err = cs.choose(Choice{Key: "file:/k"}, envOf(map[string]string{"LOFT_ADMIN_URL": "http://other:1"}))
	x.NoError(err)
	x.Equal("http://other:1", c.Url)

	c, err = cs.choose(Choice{}, envOf(map[string]string{"LOFT_ADMIN_KEY": "env:K", "LOFT_ADMIN_URL": "http://e:8081"}))
	x.NoError(err)
	x.Equal(Operator, c.Kind, "the environment over the file")
	x.Equal("http://e:8081", c.Url)
	c, err = cs.choose(Choice{}, envOf(map[string]string{"LOFT_CONNECTION": "ops"}))
	x.NoError(err)
	x.Equal("ops", c.Name)
	c, err = cs.choose(Choice{Url: "https://other.example/"}, envOf(map[string]string{"LOFT_TOKEN": "t"}))
	x.NoError(err)
	x.Equal(chosen{Connection: &Connection{Kind: Person, Url: "https://other.example"}}, c, "a script's, as whoever its token is")
	c, err = cs.choose(Choice{Url: "http://e:8081"}, envOf(map[string]string{"LOFT_TOKEN": "t", "LOFT_ADMIN_KEY": "env:K"}))
	x.NoError(err)
	x.Equal(Operator, c.Kind, "an operator's key says whose --url is")

	for _, v := range []struct {
		flags Choice
		env   map[string]string
		says  string
	}{
		{Choice{Name: "ops", Key: "env:K"}, nil, "not both"},
		{Choice{}, map[string]string{"LOFT_CONNECTION": "ops", "LOFT_ADMIN_KEY": "env:K"}, "not both"},
		{Choice{Url: "http://e:8081"}, nil, "names nobody"},
		{Choice{Url: "http://e:8081", Name: "ops"}, nil, "not both"},
		{Choice{Name: "nowhere"}, nil, `no connection "nowhere"`},
		{Choice{}, map[string]string{"LOFT_CONNECTION": "nowhere"}, `no connection "nowhere"`},
		{Choice{Key: "the-key-itself-of-a-good-length"}, nil, "by reference"},
		{Choice{}, map[string]string{"LOFT_ADMIN_KEY": "the-key-itself-of-a-good-length"}, "by reference"},
		{Choice{Key: "env:"}, nil, "by reference"},
	} {
		_, err := cs.choose(v.flags, envOf(v.env))
		x.ErrorContains(err, v.says, "%+v %v", v.flags, v.env)
	}

	_, err = (&connections{Connections: map[string]*Connection{}}).choose(Choice{}, none)
	x.ErrorIs(err, errNoConnection)
	_, err = (&connections{Current: "gone", Connections: map[string]*Connection{}}).choose(Choice{}, none)
	x.ErrorContains(err, `no connection "gone"`)
}

// TestAKeyIsNamedAndNeverKept: an operator's key is read where its reference
// says, and one written out is refused -- in the file as on the command
// line.
func TestAKeyIsNamedAndNeverKept(t *testing.T) {
	x := require.New(t)
	dir := t.TempDir()
	file := filepath.Join(dir, "operator.key")
	x.NoError(os.WriteFile(file, []byte(" a-key-of-a-good-length-from-a-file \n"), 0o600))
	t.Setenv("LOFT_TEST_OPERATOR_KEY", "a-key-of-a-good-length-from-the-env")

	k, err := keyOf("file:" + file)
	x.NoError(err)
	x.Equal("a-key-of-a-good-length-from-a-file", k)
	k, err = keyOf("env:LOFT_TEST_OPERATOR_KEY")
	x.NoError(err)
	x.Equal("a-key-of-a-good-length-from-the-env", k)
	_, err = keyOf("env:LOFT_TEST_NOT_SET")
	x.ErrorContains(err, "not set")
	_, err = keyOf("file:" + filepath.Join(dir, "nothing"))
	x.Error(err)
	x.NoError(os.WriteFile(filepath.Join(dir, "empty"), nil, 0o600))
	_, err = keyOf("file:" + filepath.Join(dir, "empty"))
	x.ErrorContains(err, "empty")
	_, err = keyOf("a-key-itself")
	x.ErrorIs(err, errLiteralKey)

	path := filepath.Join(dir, "client.json")
	t.Setenv("LOFT_CLIENT_CONFIG", path)
	for body, says := range map[string]string{
		`{"connections": {"ops": {"kind": "operator", "url": "http://e:8081", "key": "the-key-itself"}}}`: "by reference",
		`{"connections": {"x": {"kind": "robot", "url": "http://e:8081"}}}`:                               "a person's or an operator's",
	} {
		x.NoError(os.WriteFile(path, []byte(body), 0o600))
		_, err := loadConnections()
		x.ErrorContains(err, says, body)
	}

	cs := &connections{Current: "ops", Connections: map[string]*Connection{"ops": {Kind: Operator, Url: "http://e:8081", Key: "file:" + file}}}
	x.NoError(cs.save())
	b, err := os.ReadFile(path)
	x.NoError(err)
	x.NotContains(string(b), "a-key-of-a-good-length", "the key is in no file this keeps")
	st, err := os.Stat(path)
	x.NoError(err)
	x.Equal(os.FileMode(0o600), st.Mode().Perm())
	got, err := loadConnections()
	x.NoError(err)
	x.Equal(cs, got)
}

// TestASessionKeptBeforeIsNoCredential: a terminal signed in before D97 held a
// session in the file. The connection is still one, with nobody signed in on
// it, and the session is out of the file when it is next written.
func TestASessionKeptBeforeIsNoCredential(t *testing.T) {
	x := require.New(t)
	path := filepath.Join(t.TempDir(), "client.json")
	t.Setenv("LOFT_CLIENT_CONFIG", path)
	t.Setenv("LOFT_TOKEN", "")
	x.NoError(os.WriteFile(path, []byte(`{"current":"app","connections":{"app":{"kind":"person","url":"https://loft.example","cookie":"loft_session","key":"the-old-session"}}}`), 0o600))

	cs, err := loadConnections()
	x.NoError(err)
	c, err := cs.choose(Choice{}, envOf(nil))
	x.NoError(err)
	conn, err := c.dial()
	x.NoError(err)
	err = conn.Invoke(t.Context(), app.PartyService_Me_FullMethodName, &app.PartyMeRequest{}, &app.PartyMeResponse{})
	x.Equal(errNoLogin, err, "nothing was sent")
	x.NoError(cs.save())
	b, err := os.ReadFile(path)
	x.NoError(err)
	x.NotContains(string(b), "the-old-session")
}

// TestAConnectionSaysWhoItIs: a person's carries their credential, and an
// operator's their key, and a person's is sent nowhere in the clear. Neither names a workspace: a deployment serves one
// (D85).
func TestAConnectionSaysWhoItIs(t *testing.T) {
	x := require.New(t)
	t.Setenv("LOFT_TEST_OPERATOR_KEY", "a-key-of-a-good-length")

	t.Setenv("LOFT_CLIENT_CONFIG", filepath.Join(t.TempDir(), "client.json"))
	t.Setenv("LOFT_TOKEN", "a-persons-token")

	p := chosen{Name: "app", Connection: &Connection{Kind: Person, Url: "https://loft.example/"}}
	c, err := p.dial()
	x.NoError(err)
	x.Equal("https://loft.example", c.base)
	req, err := c.request(t.Context(), app.PartyService_Me_FullMethodName, "application/proto", nil)
	x.NoError(err)
	x.Equal("Bearer a-persons-token", req.Header.Get("Authorization"))
	p = chosen{Connection: &Connection{Kind: Person, Url: "http://loft.example"}}
	_, err = p.dial()
	x.ErrorContains(err, "a person's address is https")

	o := chosen{Connection: &Connection{Kind: Operator, Url: "http://127.0.0.1:8081", Key: "env:LOFT_TEST_OPERATOR_KEY"}}
	c, err = o.dial()
	x.NoError(err)
	x.Equal("Bearer a-key-of-a-good-length", c.header.Get("Authorization"))
}

// TestCallsThatBelieveOneCaShareAConnection: a sign-in that waits and an
// assistant that calls for as long as it is open ask over the TCP connection
// they have, as those of an address the system knows do, and not over one
// more each time. What is shared is what the CA's file holds and not where it
// is: once another CA is written there, the one before is believed no longer.
func TestCallsThatBelieveOneCaShareAConnection(t *testing.T) {
	x := require.New(t)
	t.Setenv("LOFT_CLIENT_CONFIG", filepath.Join(t.TempDir(), "client.json"))
	t.Setenv("LOFT_TOKEN", "a-persons-token")
	var accepted atomic.Int32
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	srv.Config.ErrorLog = log.New(io.Discard, "", 0)
	srv.Config.ConnState = func(_ net.Conn, s http.ConnState) {
		if s == http.StateNew {
			accepted.Add(1)
		}
	}
	srv.StartTLS()
	t.Cleanup(srv.Close)

	_, key, err := ed25519.GenerateKey(rand.Reader)
	x.NoError(err)
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "another CA"},
		NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(time.Hour),
		IsCA: true, BasicConstraintsValid: true, KeyUsage: x509.KeyUsageCertSign,
	}
	another, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, key.Public(), key)
	x.NoError(err)

	ca := filepath.Join(t.TempDir(), "ca.pem")
	write := func(der []byte) {
		x.NoError(os.WriteFile(ca, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), 0o600))
	}
	c := chosen{Name: "app", Connection: &Connection{Kind: Person, Url: srv.URL, Ca: ca}}
	poll := func() error {
		// As roster's sign-in asks: with the connection's client.
		client, err := c.client()
		x.NoError(err)
		res, err := client.Get(srv.URL)
		if err != nil {
			return err
		}
		return res.Body.Close()
	}
	call := func() error {
		conn, err := c.dial()
		x.NoError(err)
		return conn.Invoke(t.Context(), "/loft.PartyService/Me", &emptypb.Empty{}, &emptypb.Empty{})
	}

	write(srv.Certificate().Raw)
	for range 2 {
		x.NoError(poll())
		x.NoError(call())
	}
	x.EqualValues(1, accepted.Load(), "each call connected anew")

	write(another)
	x.ErrorContains(poll(), "certificate")
	x.ErrorContains(call(), "certificate")
}

// TestOnlyACallOfTheOtherKindIsToldWhichConnection: what a refusal says is
// changed only where the call went to the other kind -- the operator's own
// methods on a person's connection, a method the entry point's table does not
// name on an operator's -- and only of what a server says of a method it does
// not serve. The code is the server's, and so are the details.
func TestOnlyACallOfTheOtherKindIsToldWhichConnection(t *testing.T) {
	x := require.New(t)
	owed := app.OperatorTrailService_Owed_FullMethodName
	members := app.HolderService_List_FullMethodName
	list := app.AssetService_List_FullMethodName

	for _, v := range []struct {
		kind   Kind
		method string
		code   codes.Code
		says   string
	}{
		{Person, owed, codes.Unimplemented, "is the operator's, and this is a person's connection"},
		{Person, owed, codes.PermissionDenied, "is the operator's, and this is a person's connection"},
		{Person, app.TenantContractService_Add_FullMethodName, codes.PermissionDenied, "is the operator's, and this is a person's connection"},
		{Person, app.TenantService_Close_FullMethodName, codes.PermissionDenied, "is the operator's, and this is a person's connection"},
		{Operator, list, codes.Unimplemented, "is a person's, and this is an operator's connection"},
		{Operator, list, codes.PermissionDenied, "is a person's, and this is an operator's connection"},
		{Person, owed, codes.Unavailable, "as it was"},
		{Operator, list, codes.NotFound, "as it was"},
		{Person, members, codes.PermissionDenied, "as it was"},
		{Operator, members, codes.PermissionDenied, "as it was"},
		{Person, list, codes.PermissionDenied, "as it was"},
		{Operator, owed, codes.Unimplemented, "as it was"},
		{"", owed, codes.Unimplemented, "as it was"},
	} {
		st, err := status.New(v.code, "as it was").WithDetails(&errdetails.ErrorInfo{Reason: "kept"})
		x.NoError(err)
		got := status.Convert(refusal(v.kind, v.method, st.Err()))
		x.Equal(v.code, got.Code(), "%s %s", v.kind, v.method)
		x.Contains(got.Message(), v.says, "%s %s %s", v.kind, v.method, v.code)
		x.Len(got.Details(), 1, "the details are the server's")
	}
	x.NoError(refusal(Person, owed, nil))
	x.Equal(io.EOF, refusal(Operator, list, io.EOF), "a stream's end is no refusal")
}

// TestWhatIsTheOperatorsAloneIsWhatNoRoleIsGiven: the operator's own
// services, and an entity's methods the entry point serves and no role of a
// workspace is given; an entity's method both serve is either kind's, and one
// the entry point does not serve is nobody's to say of.
func TestWhatIsTheOperatorsAloneIsWhatNoRoleIsGiven(t *testing.T) {
	x := require.New(t)
	for m, alone := range map[string]bool{
		app.OperatorTrailService_Verify_FullMethodName: true,
		app.OperatorAuthService_Whoami_FullMethodName:  true,
		app.TenantContractService_Add_FullMethodName:   true,
		app.LegalHoldService_Patch_FullMethodName:      true,
		app.EventService_Redact_FullMethodName:         true,
		app.TenantService_Close_FullMethodName:         true,
		app.TenantService_Restore_FullMethodName:       true,
		app.TenantService_Export_FullMethodName:        true,
		app.TenantService_List_FullMethodName:          false,
		app.HolderService_List_FullMethodName:          false,
		app.TenantContractService_List_FullMethodName:  false,
		app.AccessReviewService_List_FullMethodName:    false,
		app.AssetService_List_FullMethodName:           false,
		app.EventService_Add_FullMethodName:            false,
	} {
		x.Equal(alone, operatorOnly(m), m)
	}
}
