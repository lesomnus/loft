package admincli_test

import (
	"context"
	"encoding/base64"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"testing"
	"time"

	"github.com/lesomnus/payday/pdtest"
	"github.com/lesomnus/payday/serve"
	"github.com/stretchr/testify/require"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cli"
	admincli "github.com/lesomnus/loft/cli/admin"
	"github.com/lesomnus/loft/cmd"
	entaccess "github.com/lesomnus/loft/internal/ent/access"
	"github.com/lesomnus/loft/internal/ent/holder"
	"github.com/lesomnus/loft/internal/proctest"
)

// door is `loft-admin serve`, the command, running beside a deployment until
// its `stop` is called.
type door struct {
	*deployment
	at    string
	stop  func()
	ended chan error
}

func serveDoor(t *testing.T) *door {
	t.Helper()
	x := require.New(t)

	c := cmd.Config{}
	c.Db.Driver, c.Db.Dsn = pdtest.DB(t)
	c.Watch.Broker = "memory"
	c.App.Files = t.TempDir()
	c.Auth.Roster.Db.Driver, c.Auth.Roster.Db.Dsn = pdtest.DB(t)
	c.Auth.Roster.Tenant = "acme"
	_, err := run(t, cli.NewCmdInit(&c), "--login", "owner", "--password", "owner1234")
	x.NoError(err)
	// Beside it, to look at what the command left written.
	s, err := cmd.Build(t.Context(), c)
	x.NoError(err)
	t.Cleanup(func() { s.Close() })

	c.Admin.Addr = proctest.Free(t)
	c.Admin.Keys = map[string]string{"alice": key}
	d := &door{deployment: &deployment{c: c, s: s, url: "http://" + c.Admin.Addr}, at: c.Admin.Addr, ended: make(chan error, 1)}

	// `serve` alone, given its configuration rather than a file of it.
	served := d.c
	root := admincli.Cmd(&served)
	ctx, stop := context.WithCancel(context.Background())
	t.Cleanup(stop)
	d.stop = stop
	for _, k := range root.Commands {
		if k.Name == "serve" {
			go func() { d.ended <- k.Run(ctx, nil) }()
		}
	}
	x.Eventually(func() bool { return d.listens() }, time.Minute, 10*time.Millisecond, "the entry point did not come up")

	return d
}

func (d *door) listens() bool {
	c, err := net.Dial("tcp", d.at)
	if err != nil {
		return false
	}
	c.Close()
	return true
}

// asking is a call of `method` whose body is what is written to what it
// answers with: a call the door is answering until that is closed.
func (d *door) asking(t *testing.T, method, contentType string) (*io.PipeWriter, <-chan answer) {
	t.Helper()

	r, w := io.Pipe()
	t.Cleanup(func() { w.Close() })
	req, err := http.NewRequest(http.MethodPost, d.url+method, r)
	require.NoError(t, err)
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("Connect-Protocol-Version", "1")
	req.Header.Set("Authorization", "Bearer "+key)

	out := make(chan answer, 1)
	go func() {
		res, err := (&http.Client{Transport: &http.Transport{DisableKeepAlives: true}}).Do(req)
		if err != nil {
			out <- answer{err: err}
			return
		}
		defer res.Body.Close()
		b, err := io.ReadAll(res.Body)
		out <- answer{code: res.StatusCode, body: b, err: err}
	}()

	return w, out
}

type answer struct {
	code int
	body []byte
	err  error
}

// stopped waits for the command to end, by the longest it says it takes.
func (d *door) stopped(t *testing.T) {
	t.Helper()
	select {
	case err := <-d.ended:
		require.NoError(t, err, "a stop that was asked for is not a failure")
	case <-time.After(cmd.Stop.Total() + 2*time.Second):
		require.FailNow(t, "the entry point was told to stop, and takes longer than it says it does")
	}
}

// TestACallTheEntryPointIsAnsweringWhenItStopsIsAnswered: what an operator had
// asked when the stop began is answered, and what it read is on the access
// record; the command waits for it, where it returned as the listener closed
// and closed what the call was answered with. And nothing new is taken.
func TestACallTheEntryPointIsAnsweringWhenItStopsIsAnswered(t *testing.T) {
	x := require.New(t)
	d := serveDoor(t)
	owner, err := d.s.Ent.Holder.Query().Where(holder.Alias("owner")).Only(t.Context())
	x.NoError(err)

	body, answered := d.asking(t, app.HolderService_Get_FullMethodName, "application/json")
	msg := []byte(`{"ref":{"id":"` + base64.StdEncoding.EncodeToString(owner.Id[:]) + `"}}`)
	// Read by the client's transport once it is on its way, and so by the
	// server before the stop but for the connection between them, which the
	// answer to another made after it says is taken.
	_, err = body.Write(msg[:1])
	x.NoError(err)
	x.True(d.listens())
	res, err := http.Get(d.url + "/")
	x.NoError(err)
	res.Body.Close()

	d.stop()
	x.Eventually(func() bool { return !d.listens() }, serve.ShutdownGrace/2, 5*time.Millisecond, "the entry point goes on taking connections")
	select {
	case err := <-d.ended:
		x.FailNow("the command returned with a call unanswered", "%v", err)
	case <-time.After(100 * time.Millisecond):
	}

	_, err = body.Write(msg[1:])
	x.NoError(err)
	x.NoError(body.Close())
	a := <-answered
	x.NoError(a.err, "the call was cut")
	x.Equal(http.StatusOK, a.code, string(a.body))
	x.Contains(string(a.body), `"owner"`)
	d.stopped(t)

	n, err := d.s.Ent.Access.Query().Where(entaccess.ActionEQ(app.HolderService_Get_FullMethodName)).Count(t.Context())
	x.NoError(err)
	x.Equal(1, n, "the read was answered and is not on the record")
}

// TestTheEntryPointStopsWithAStreamOpen: a stream an operator has open and does
// not end -- an export being sent up to be put back -- is cut when the grace is
// over, and the command ends.
func TestTheEntryPointStopsWithAStreamOpen(t *testing.T) {
	x := require.New(t)
	d := serveDoor(t)

	// Said over a connection held here, since an HTTP client waits for a body
	// it is sending before it says the connection is gone.
	c, err := net.Dial("tcp", d.at)
	x.NoError(err)
	defer c.Close()
	msg := []byte(`{"options":{"dryRun":true}}`)
	msg = append(binary.BigEndian.AppendUint32([]byte{0}, uint32(len(msg))), msg...)
	_, err = fmt.Fprintf(c, "POST %s HTTP/1.1\r\nHost: %s\r\nContent-Type: application/connect+json\r\nConnect-Protocol-Version: 1\r\nAuthorization: Bearer %s\r\nTransfer-Encoding: chunked\r\n\r\n%x\r\n%s\r\n",
		app.OperatorTenantService_Import_FullMethodName, d.at, key, len(msg), msg)
	x.NoError(err)
	res, err := http.Get(d.url + "/")
	x.NoError(err)
	res.Body.Close()

	began := time.Now()
	d.stop()
	d.stopped(t)
	x.GreaterOrEqual(time.Since(began), serve.ShutdownGrace, "the stream was not given the grace, or was never open")

	x.NoError(c.SetReadDeadline(time.Now().Add(serve.ShutdownGrace)))
	_, err = io.Copy(io.Discard, c)
	x.NotErrorIs(err, os.ErrDeadlineExceeded, "the command returned and left the stream open")
}
