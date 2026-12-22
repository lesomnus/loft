package cmd

import (
	"context"

	"google.golang.org/grpc"
)

// ServeHttp is [Server.serveHttp]: the listener a process opens, rather than
// a server of a test's own that would say TLS whether this one does or not.
func (s *Server) ServeHttp(ctx context.Context, c Config, g *grpc.Server) (func(context.Context) bool, error) {
	return s.serveHttp(ctx, c, g)
}
