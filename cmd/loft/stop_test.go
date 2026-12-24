package main

import (
	"strings"
	"syscall"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/proctest"
)

func TestMain(m *testing.M) { proctest.Main(m, main) }

// TestLoftStopsWhenItIsToldTo: `loft serve` ends by its own path, status 0,
// at either of the signals a process is asked to stop with. `docker stop` and
// Kubernetes send the second, which nothing took: the process died of it where
// it stood, and what it had left to write with it.
func TestLoftStopsWhenItIsToldTo(t *testing.T) {
	for _, sig := range []syscall.Signal{syscall.SIGINT, syscall.SIGTERM} {
		t.Run(sig.String(), func(t *testing.T) {
			x := require.New(t)
			addr := proctest.Free(t)
			p := proctest.Start(t, addr, map[string]any{
				"server": map[string]any{"addr": "127.0.0.1:0", "http": map[string]any{"addr": addr, "allow_web": true}},
			}, "serve")

			v := p.Signalled(t, sig, cmd.Stop.Total())
			x.True(v.Exited(), "it died of the signal: %v\n%s", v.Signal(), p.Said())
			x.Zero(v.ExitStatus(), p.Said())
			x.Equal(1, strings.Count(p.Said(), "stopping: what is being answered"), "the log says once that a stop began\n%s", p.Said())
			x.NotContains(p.Said(), "stopping: the grace ran out", "nothing was open")
		})
	}
}
