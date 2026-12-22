package cmd

import (
	"context"

	"google.golang.org/grpc"
)

// FlushWithin is [flushWithin], for a test that would otherwise wait it out.
var FlushWithin = &flushWithin

// ServeHttp is [Server.serveHttp]: the listener a process opens, rather than
// a server of a test's own that would say TLS whether this one does or not.
func (s *Server) ServeHttp(ctx context.Context, c Config, g *grpc.Server) (func(), error) {
	return s.serveHttp(ctx, c, g)
}
