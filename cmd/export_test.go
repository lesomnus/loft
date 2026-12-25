package cmd

import (
	"context"

	"google.golang.org/grpc"

	"github.com/lesomnus/payday/serve"
)

// ServeHttp serves [Server.listenHttp]: the listener a process opens, rather
// than a server of a test's own that would say TLS whether this one does or
// not. What it answers with stops it.
func (s *Server) ServeHttp(ctx context.Context, c Config, g *grpc.Server) (func(), error) {
	h, err := s.listenHttp(ctx, c, g)
	if err != nil {
		return nil, err
	}

	serving, end := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() {
		defer close(done)
		_ = Stop.Serve(serving, serve.Plane{Grpc: g, Http: h})
	}()

	return func() { end(); <-done }, nil
}
