package cmd_test

import (
	"context"
	"fmt"
	"net"
	"sync"
	"testing"
	"time"

	"github.com/goccy/go-yaml"
	"github.com/lesomnus/otx/log"
	"github.com/lesomnus/payday/serve"
	"github.com/stretchr/testify/require"
	collectorlogspb "go.opentelemetry.io/proto/otlp/collector/logs/v1"
	"google.golang.org/grpc"

	"github.com/lesomnus/loft/cmd"
)

// logSink is a collector's logs service, keeping the bodies it is sent and
// the service each came from.
type logSink struct {
	collectorlogspb.UnimplementedLogsServiceServer

	mu     sync.Mutex
	bodies map[string]string
}

func (s *logSink) Export(_ context.Context, req *collectorlogspb.ExportLogsServiceRequest) (*collectorlogspb.ExportLogsServiceResponse, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, rl := range req.GetResourceLogs() {
		service := ""
		for _, a := range rl.GetResource().GetAttributes() {
			if a.GetKey() == "service.name" {
				service = a.GetValue().GetStringValue()
			}
		}
		for _, sl := range rl.GetScopeLogs() {
			for _, r := range sl.GetLogRecords() {
				s.bodies[r.GetBody().GetStringValue()] = service
			}
		}
	}

	return &collectorlogspb.ExportLogsServiceResponse{}, nil
}

// TestTelemetryReachesACollector is `otel:` naming the OTLP exporter, as a
// deployment with a collector writes it: it builds, and what is logged
// arrives there, said to be from Loft.
func TestTelemetryReachesACollector(t *testing.T) {
	x := require.New(t)

	lis, err := net.Listen("tcp", "127.0.0.1:0")
	x.NoError(err)
	sink := &logSink{bodies: map[string]string{}}
	srv := grpc.NewServer()
	collectorlogspb.RegisterLogsServiceServer(srv, sink)
	go srv.Serve(lis)
	t.Cleanup(srv.Stop)

	var c cmd.Config
	x.NoError(yaml.Unmarshal([]byte(`
exporters:
  otlp:
    endpoint: http://`+lis.Addr().String()+`
providers:
  logger:
    processors: [resource/loft]
    exporters: [otlp]
`), &c.Otel))

	ctx, done, err := cmd.Telemetry(t.Context(), &c)
	x.NoError(err)
	log.From(ctx).InfoContext(ctx, "telemetry: over OTLP")
	done()

	sink.mu.Lock()
	defer sink.mu.Unlock()
	x.Equal(map[string]string{"telemetry: over OTLP": "loft"}, sink.bodies)
}

// TestWhatWasSaidLastReachesTheCollector: a record made just before the process
// was told to stop is with the collector once what shuts the telemetry down has
// run -- which it does with the context the signal ended, since that is the one
// the process was started with.
//
// Many times over, because giving a done context to the exporters loses the
// batch or does not by which of two goroutines comes first.
func TestWhatWasSaidLastReachesTheCollector(t *testing.T) {
	x := require.New(t)

	lis, err := net.Listen("tcp", "127.0.0.1:0")
	x.NoError(err)
	sink := &logSink{bodies: map[string]string{}}
	srv := grpc.NewServer()
	collectorlogspb.RegisterLogsServiceServer(srv, sink)
	go srv.Serve(lis)
	t.Cleanup(srv.Stop)

	for i := range 20 {
		c := sendingLogs(t, lis.Addr().String(), "{}")
		ctx, stop := context.WithCancel(t.Context())
		ctx, done, err := cmd.Telemetry(ctx, &c)
		x.NoError(err)
		log.From(ctx).InfoContext(ctx, fmt.Sprintf("the last word %d", i))
		stop()
		done()

		sink.mu.Lock()
		n := len(sink.bodies)
		sink.mu.Unlock()
		x.Equal(i+1, n, "the last record was lost")
	}
}

// TestACollectorThatDoesNotAnswerHoldsNoStop: what a collector takes a
// connection for and never answers is given up, by when Loft says it is.
func TestACollectorThatDoesNotAnswerHoldsNoStop(t *testing.T) {
	x := require.New(t)

	lis, err := net.Listen("tcp", "127.0.0.1:0")
	x.NoError(err)
	defer lis.Close()

	// Sent at once, so that one batch is on its way when the stop comes and the
	// other is waiting behind it.
	c := sendingLogs(t, lis.Addr().String(), "{batch: {flush_timeout: 1ms}}")
	ctx, stop := context.WithCancel(t.Context())
	defer stop()
	ctx, done, err := cmd.Telemetry(ctx, &c)
	x.NoError(err)
	log.From(ctx).InfoContext(ctx, "nobody is listening")
	conn, err := lis.Accept()
	x.NoError(err)
	defer conn.Close()
	log.From(ctx).InfoContext(ctx, "nor to this")
	stop()

	began := time.Now()
	done()
	x.Less(time.Since(began), serve.TelemetryGrace+2*time.Second, "the stop waits on a collector that does not answer")
}

// sendingLogs is a deployment whose log goes to the collector at `addr`.
func sendingLogs(t *testing.T, addr, queue string) cmd.Config {
	t.Helper()

	var c cmd.Config
	require.NoError(t, yaml.Unmarshal([]byte(`
exporters:
  otlp:
    endpoint: http://`+addr+`
    sending_queue: `+queue+`
providers:
  logger:
    exporters: [otlp]
`), &c.Otel))

	return c
}

// TestAnExitWaitsOnACollectorForAMomentOnly: with `otel:` naming a collector
// nothing answers at, the last batch is given up after a moment rather than
// waited on for the OTLP exporter's ten seconds, so a collector that is down
// does not hold an operator's command at its last line.
func TestAnExitWaitsOnACollectorForAMomentOnly(t *testing.T) {
	x := require.New(t)

	// An address nothing listens at.
	lis, err := net.Listen("tcp", "127.0.0.1:0")
	x.NoError(err)
	addr := lis.Addr().String()
	x.NoError(lis.Close())

	var c cmd.Config
	x.NoError(yaml.Unmarshal([]byte(`
exporters:
  otlp:
    endpoint: http://`+addr+`
providers:
  logger:
    processors: [resource/loft]
    exporters: [otlp]
`), &c.Otel))

	ctx, done, err := cmd.Telemetry(t.Context(), &c)
	x.NoError(err)
	log.From(ctx).InfoContext(ctx, "telemetry: nobody to send this to")

	began := time.Now()
	done()
	x.Less(time.Since(began), serve.TelemetryGrace+2*time.Second, "the exit waited on the collector")
}
