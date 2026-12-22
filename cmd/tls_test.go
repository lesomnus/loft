package cmd_test

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"io"
	"log/slog"
	"math/big"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/lesomnus/otx/log"
	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdtest"
	"github.com/lesomnus/xli/cfg/ref"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/status"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cmd"
)

// browserConfig is a deployment that opens the HTTP listener, on a port of
// the system's choosing, under `t`.
func browserConfig(t *testing.T, v config.TlsConfig) cmd.Config {
	c := cmd.Config{}
	c.Db.Driver, c.Db.Dsn = pdtest.DB(t)
	c.Auth.Roster.Db.Driver, c.Auth.Roster.Db.Dsn = pdtest.DB(t)
	c.Watch.Broker = config.BrokerMemory
	c.App.Files = t.TempDir()
	c.Server.Http = config.HttpConfig{Addr: "127.0.0.1:0", AllowWeb: true}
	c.Server.Tls = v
	return c
}

// TestTheHttpListenerServesTheServersTls: `server.tls` is both listeners'
// (payday 364852e). The HTTP one never read it: a deployment that named a
// certificate served the page, its sign-in and every call of it in plaintext,
// and one that named a client CA asked nobody for a certificate there. It is
// asked of the listener the process opens, with the routes and the headers
// in front that a browser meets.
func TestTheHttpListenerServesTheServersTls(t *testing.T) {
	cert, key, pair, roots := certificate(t)
	_, _, stranger, _ := certificate(t)

	for _, tc := range []struct {
		name string
		tls  config.TlsConfig
	}{
		{"no certificate", config.TlsConfig{}},
		{"a certificate", config.TlsConfig{Cert: fileRef(t, cert), Key: fileRef(t, key)}},
		{"a client CA", config.TlsConfig{Cert: fileRef(t, cert), Key: fileRef(t, key), ClientCA: fileRef(t, cert)}},
		{"a client CA, optional", config.TlsConfig{Cert: fileRef(t, cert), Key: fileRef(t, key), ClientCA: fileRef(t, cert), ClientCertOptional: true}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			x := require.New(t)

			var said bytes.Buffer
			ctx := log.Into(t.Context(), slog.New(slog.NewJSONHandler(&said, nil)))
			c := browserConfig(t, tc.tls)
			s, err := cmd.Build(context.Background(), c)
			x.NoError(err)
			t.Cleanup(func() { s.Close() })
			g, err := s.Grpc(context.Background(), c)
			x.NoError(err)
			t.Cleanup(g.Stop)
			stop, err := s.ServeHttp(ctx, c, g)
			x.NoError(err)
			t.Cleanup(func() { stop(context.Background()) })
			addr := httpAddr(x, said.Bytes())

			ours := &tls.Config{RootCAs: roots, MinVersion: tls.VersionTLS12}
			if tc.tls.Active() {
				ours.Certificates = []tls.Certificate{pair}
			}
			client := browser(t, ours)

			// Plaintext is answered where there is no certificate, and by
			// nothing of Loft's where there is one.
			res, err := client.Get("http://" + addr + "/healthz")
			x.NoError(err)
			body, err := io.ReadAll(res.Body)
			res.Body.Close()
			x.NoError(err)
			if !tc.tls.Active() {
				x.Equal(http.StatusOK, res.StatusCode)
				x.Equal("ok", string(body))
				return
			}
			x.Equal(http.StatusBadRequest, res.StatusCode, "plaintext reached a route: %s", body)
			x.Empty(res.Header.Get("X-Content-Type-Options"), "plaintext reached what Loft serves")

			res, err = client.Get("https://" + addr + "/healthz")
			x.NoError(err)
			res.Body.Close()
			x.Equal(http.StatusOK, res.StatusCode)
			x.Equal(2, res.ProtoMajor, "HTTP/2 is said to a browser over TLS")
			x.Equal("nosniff", res.Header.Get("X-Content-Type-Options"))

			// A page's call reaches the chain, which asks who it is; and so
			// does a gRPC client's, on this very port.
			req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, "https://"+addr+app.PartyService_Me_FullMethodName, strings.NewReader("{}"))
			x.NoError(err)
			req.Header.Set("Content-Type", "application/json")
			req.Header.Set("Connect-Protocol-Version", "1")
			res, err = client.Do(req)
			x.NoError(err)
			body, err = io.ReadAll(res.Body)
			res.Body.Close()
			x.NoError(err)
			x.Equal(http.StatusUnauthorized, res.StatusCode, string(body))
			x.Contains(string(body), `"unauthenticated"`)

			cc, err := grpc.NewClient(addr, grpc.WithTransportCredentials(credentials.NewTLS(ours)))
			x.NoError(err)
			t.Cleanup(func() { cc.Close() })
			_, err = app.NewPartyServiceClient(cc).Me(t.Context(), &app.PartyMeRequest{})
			x.Equal(codes.Unauthenticated, status.Code(err), "%v", err)

			if tc.tls.ClientCA.IsZero() {
				return
			}
			nobody := ours.Clone()
			nobody.Certificates = nil
			res, err = browser(t, nobody).Get("https://" + addr + "/healthz")
			if tc.tls.ClientCertOptional {
				x.NoError(err)
				res.Body.Close()
				x.Equal(http.StatusOK, res.StatusCode)
			} else {
				x.Error(err, "a client with no certificate was served")
			}

			// Offered whatever the server asks for, so that an optional
			// certificate is checked and not left at home.
			other := ours.Clone()
			other.GetClientCertificate = func(*tls.CertificateRequestInfo) (*tls.Certificate, error) { return &stranger, nil }
			_, err = browser(t, other).Get("https://" + addr + "/healthz")
			x.Error(err, "a certificate of another CA was taken")
		})
	}
}

// TestACertificateThatDoesNotReadOpensNoHttpPort: what `server.tls` names is
// read before the port is opened, so a process with a broken one ends as it
// starts, and says which.
func TestACertificateThatDoesNotReadOpensNoHttpPort(t *testing.T) {
	missing := filepath.Join(t.TempDir(), "missing.pem")
	for _, v := range []config.TlsConfig{
		{Enabled: true},
		{Cert: fileRef(t, missing), Key: fileRef(t, missing)},
		{ClientCA: fileRef(t, missing)},
	} {
		x := require.New(t)
		var said bytes.Buffer
		ctx := log.Into(t.Context(), slog.New(slog.NewJSONHandler(&said, nil)))
		c := browserConfig(t, config.TlsConfig{})
		s, err := cmd.Build(context.Background(), c)
		x.NoError(err)
		// The gRPC server of a deployment that names none: this one is
		// refused by its own listener too.
		g, err := s.Grpc(context.Background(), c)
		x.NoError(err)

		c.Server.Tls = v
		stop, err := s.ServeHttp(ctx, c, g)
		if stop != nil {
			stop(context.Background())
		}
		g.Stop()
		x.NoError(s.Close())
		x.Error(err)
		x.Empty(said.String(), "a port was opened")
	}
}

// httpAddr is where the listener says it is, in the line it writes as it
// opens.
func httpAddr(x *require.Assertions, said []byte) string {
	for line := range bytes.Lines(said) {
		var v struct{ Msg, Addr string }
		x.NoError(json.Unmarshal(line, &v))
		if v.Msg == "http" && v.Addr != "" {
			return v.Addr
		}
	}
	x.Fail("the listener said nowhere it is", string(said))
	return ""
}

// browser is an HTTP client that speaks HTTP/2 where it is offered, and
// follows no redirect.
func browser(t *testing.T, v *tls.Config) *http.Client {
	tr := &http.Transport{TLSClientConfig: v, ForceAttemptHTTP2: true}
	t.Cleanup(tr.CloseIdleConnections)
	return &http.Client{Transport: tr, Timeout: 10 * time.Second}
}

// fileRef is a certificate as a configuration names its file, `${file:…}`.
func fileRef(t *testing.T, path string) ref.String {
	t.Helper()
	var v ref.String
	require.NoError(t, v.SetFile(path))
	return v
}

// certificate is a certificate for the loopback address, signed by itself:
// where it and its key are, the pair, and a pool that trusts it.
func certificate(t *testing.T) (string, string, tls.Certificate, *x509.CertPool) {
	t.Helper()
	x := require.New(t)
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	x.NoError(err)
	v := &x509.Certificate{
		SerialNumber: big.NewInt(1), NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(time.Hour),
		IPAddresses: []net.IP{net.ParseIP("127.0.0.1")}, IsCA: true, BasicConstraintsValid: true,
		KeyUsage:    x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
		ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth, x509.ExtKeyUsageClientAuth},
	}
	der, err := x509.CreateCertificate(rand.Reader, v, v, pub, priv)
	x.NoError(err)
	k, err := x509.MarshalPKCS8PrivateKey(priv)
	x.NoError(err)
	certPem := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	keyPem := pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: k})
	dir := t.TempDir()
	cert, key := filepath.Join(dir, "tls.crt"), filepath.Join(dir, "tls.key")
	x.NoError(os.WriteFile(cert, certPem, 0o600))
	x.NoError(os.WriteFile(key, keyPem, 0o600))
	pair, err := tls.X509KeyPair(certPem, keyPem)
	x.NoError(err)
	roots := x509.NewCertPool()
	x.True(roots.AppendCertsFromPEM(certPem))
	return cert, key, pair, roots
}
