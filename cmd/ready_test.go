package cmd_test

import (
	"io"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/cmd"
)

// probe asks the served world's HTTP listener one of its two probes, on a
// connection of its own.
func (v *stopping) probe(t *testing.T, path string) (int, string) {
	t.Helper()
	c := &http.Client{Transport: &http.Transport{DisableKeepAlives: true}, Timeout: 5 * time.Second}
	res, err := c.Get("http://" + v.httpAt + path)
	require.NoError(t, err)
	defer res.Body.Close()
	b, err := io.ReadAll(res.Body)
	require.NoError(t, err)
	return res.StatusCode, string(b)
}

// TestAServerIsReadyWhileItsDatabaseAnswers (D100): `/readyz` is the database,
// and says nothing of it but that it does not answer; `/healthz` is the
// process, which a database away leaves alive.
func TestAServerIsReadyWhileItsDatabaseAnswers(t *testing.T) {
	x := require.New(t)
	v := serveToStop(t, false)

	code, said := v.probe(t, "/readyz")
	x.Equal(http.StatusOK, code)
	x.Equal("ok\n", said)

	x.NoError(v.s.Db.Close())
	code, said = v.probe(t, "/readyz")
	x.Equal(http.StatusServiceUnavailable, code)
	x.Equal("not ready\n", said, "and no word of why to whoever asks")
	x.Equal(1, v.said.about("not ready: a check fails"), "which is the log's")
	code, _ = v.probe(t, "/healthz")
	x.Equal(http.StatusOK, code, "nothing starting it again would mend")
}

// TestAServerToldToStopIsNotReady (D100): from the signal on, though what it
// is asked meanwhile it answers. Seen with a [serve.Stop.Drain], without which
// the listener closes at the signal.
func TestAServerToldToStopIsNotReady(t *testing.T) {
	x := require.New(t)
	was := cmd.Stop
	t.Cleanup(func() { cmd.Stop = was })
	cmd.Stop.Drain = 2 * time.Second
	v := serveToStop(t, false)

	v.stop()
	code, said := v.probe(t, "/readyz")
	x.Equal(http.StatusServiceUnavailable, code)
	x.Equal("stopping\n", said)
	code, _ = v.probe(t, "/healthz")
	x.Equal(http.StatusOK, code)
	x.NoError(<-v.served)
}
