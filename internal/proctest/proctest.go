// Package proctest runs a binary of Loft's as a process of its own, for what
// only a process can show: what a signal does to it, and the status it ends
// with.
//
// The binary is the test's own, which holds the package's `main`: [Main] runs
// that one where [Start] asked for it, so nothing is built apart.
package proctest

import (
	"bytes"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"

	"github.com/goccy/go-yaml"
	"github.com/lesomnus/payday/pdtest"
	"github.com/stretchr/testify/require"
)

const asked = "PROCTEST_RUN_MAIN"

// Main is a package's TestMain: its tests, or `main` in a process [Start] made.
func Main(m *testing.M, main func()) {
	if os.Getenv(asked) != "" {
		main()
		os.Exit(0)
	}
	os.Exit(m.Run())
}

// Process is a binary running.
type Process struct {
	cmd  *exec.Cmd
	done chan struct{}

	mu   sync.Mutex
	said bytes.Buffer
}

// Write keeps what the process says.
func (p *Process) Write(b []byte) (int, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.said.Write(b)
}

// Said is what the process has said, to stdout and stderr both.
func (p *Process) Said() string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.said.String()
}

// Start runs the binary with `args` on a deployment of its own, configured as
// the file says that `with` was added to, and answers once something listens
// at `addr`.
func Start(t *testing.T, addr string, with map[string]any, args ...string) *Process {
	t.Helper()
	x := require.New(t)

	db, dsn := pdtest.DB(t)
	rosterDb, rosterDsn := pdtest.DB(t)
	c := map[string]any{
		"db":    map[string]any{"driver": db, "dsn": dsn, "migrate": true},
		"watch": map[string]any{"broker": "memory"},
		"spin":  map[string]any{"lease": "local"},
		"app":   map[string]any{"files": t.TempDir()},
		"auth":  map[string]any{"roster": map[string]any{"db": map[string]any{"driver": rosterDb, "dsn": rosterDsn}}},
	}
	for k, v := range with {
		c[k] = v
	}
	b, err := yaml.Marshal(c)
	x.NoError(err)
	file := filepath.Join(t.TempDir(), "loft.yaml")
	x.NoError(os.WriteFile(file, b, 0o600))

	self, err := os.Executable()
	x.NoError(err)
	p := &Process{done: make(chan struct{})}
	p.cmd = exec.Command(self, append([]string{"--config", file}, args...)...)
	p.cmd.Dir = t.TempDir()
	// Configured by the file alone, whatever the shell the tests are run from
	// says to a Loft of its own.
	p.cmd.Env = []string{asked + "=1"}
	for _, v := range os.Environ() {
		if !strings.HasPrefix(v, "LOFT_") {
			p.cmd.Env = append(p.cmd.Env, v)
		}
	}
	p.cmd.Stdout, p.cmd.Stderr = p, p
	x.NoError(p.cmd.Start())
	go func() {
		defer close(p.done)
		_ = p.cmd.Wait()
	}()
	t.Cleanup(func() {
		_ = p.cmd.Process.Kill()
		<-p.done
	})

	for until := time.Now().Add(time.Minute); ; time.Sleep(20 * time.Millisecond) {
		if c, err := net.Dial("tcp", addr); err == nil {
			c.Close()
			return p
		}
		select {
		case <-p.done:
			x.FailNow("the process ended before it listened", p.Said())
		default:
		}
		if time.Now().After(until) {
			x.FailNow("the process did not come up", p.Said())
		}
	}
}

// Signalled sends the process `sig` and answers how it ended, which it has to
// within `limit`.
func (p *Process) Signalled(t *testing.T, sig syscall.Signal, limit time.Duration) syscall.WaitStatus {
	t.Helper()

	require.NoError(t, p.cmd.Process.Signal(sig))
	select {
	case <-p.done:
	case <-time.After(limit):
		require.FailNow(t, "the process was told to stop and did not", p.Said())
	}

	return p.cmd.ProcessState.Sys().(syscall.WaitStatus)
}

// Free is an address of this machine nothing listens at.
func Free(t *testing.T) string {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	require.NoError(t, err)
	defer l.Close()
	return l.Addr().String()
}
