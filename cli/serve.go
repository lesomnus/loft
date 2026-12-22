package cli

import (
	"context"
	"log/slog"
	"net"
	"slices"
	"strings"
	"time"

	"github.com/lesomnus/otx/log"
	"github.com/lesomnus/xli"
	entschema "github.com/protobuf-orm/ent/dialect/sql/schema"
	"golang.org/x/sync/errgroup"

	"github.com/lesomnus/payday/spin"
	"github.com/lesomnus/payday/valid"

	"github.com/lesomnus/loft/cmd"
	entmigrate "github.com/lesomnus/loft/internal/ent/migrate"
)

// NewCmdServe is `<app> serve`.
//
// It is the app's own and not payday's, for the reason at the top of
// `cmd/config.go`: the body of this command is the stack, and a framework that
// supplied it would be hiding the one thing a reader of an app most needs to
// see.
func NewCmdServe(c *cmd.Config) *xli.Command {
	return &xli.Command{
		Name:  "serve",
		Brief: "answer requests",

		Handler: xli.OnRun(func(ctx context.Context, _ *xli.Command, next xli.Next) error {
			// Telemetry first, because everything after it logs. What
			// `Build` answers with is a context carrying the providers, and
			// what reads them is `grpcx` -- so a server built on a context
			// this did not touch traces and logs into providers that discard.
			ctx, done, err := cmd.Telemetry(ctx, c)
			if err != nil {
				return err
			}
			defer done()

			// Which process of the deployment runs the loops only one of
			// them may -- named, for the reason the broker is: the default
			// would be right for one replica and silently wrong for two
			// (payday#54). Before anything is built, so that a deployment that
			// named none hears it at once. Built on this command's context,
			// after `Telemetry`, so that what it says later -- a hold lost with
			// its connection -- is in this process's log (payday#123).
			lease, err := c.Spin.Build(ctx, c.Db)
			if err != nil {
				return err
			}
			// And what a deployment of several processes needs every one of
			// them told alike, now that it has said it is one.
			if err := c.Replicas(); err != nil {
				return err
			}
			// The roster in this process, where the deployment looks like
			// production: said, and not refused -- one server on PostgreSQL
			// behind its own name is what it is for, and that is the
			// operator's to decide (docs/dev/identity.md, "내장 roster").
			if why := c.EmbeddedInProduction(); len(why) > 0 {
				log.From(ctx).WarnContext(ctx, "identity: roster runs in this process, and this deployment looks like production: "+
					"it answers this process alone, keeps people and passwords beside Loft's own data, and no other app can use them. "+
					"A deployment beyond one server runs roster apart (auth.roster.addr); see docs/dev/identity.md#내장-roster",
					slog.String("because", strings.Join(why, ", ")))
			}

			s, err := cmd.Build(ctx, *c)
			if err != nil {
				return err
			}
			// After the listeners and the loops, which are what calls into the
			// roster in this process and the database: `together`, below, has
			// returned by then.
			defer s.CloseWithin(ctx, cmd.CloseGrace)

			// The database, before anything is served on it.
			//
			// payday owns some of this app's schema, so a field added to a
			// holder there arrives in `internal/ent` the next time this app
			// generates -- and nothing about that is loud. It compiles, the
			// tests pass against a database the tests just created, and the
			// first sign of trouble is a column that is not there in the one
			// handler that reads it.
			//
			// So one of the two happens here, and which one is the operator's
			// to say. `db.migrate: true` hands the serving process the right to
			// alter tables, which is right for development and is a thing to
			// decide on purpose; anything else and the shapes have to agree
			// already.
			if c.Db.Migrate {
				if err := Migrate(ctx, s); err != nil {
					return err
				}
			} else if err := entschema.Check(ctx, s.Db, s.Dialect, entmigrate.Tables); err != nil {
				return err
			} else if err := valid.Columns(ctx, s.Db, s.Dialect, entmigrate.Tables); err != nil {
				// A column nothing writes that takes no row without a value
				// is refused, where an invalid index below is served over: it
				// is not a cost to every write but the end of every write to
				// its table, and a server that starts on it fails in whichever
				// handler writes there first (payday#228).
				return err
			} else if err := valid.Indexes(ctx, s.Db, s.Dialect, entmigrate.Tables); err != nil {
				// An index PostgreSQL left invalid is said, and served over:
				// the check above finds it by its name. It costs every write
				// and the reads that wanted it, which is a thing to fix and
				// not a reason to stop serving -- refused here, the next
				// restart would be an outage until somebody had built it
				// again. `loft migrate` is what refuses it (payday#176).
				log.From(ctx).WarnContext(ctx, "db: serving over an index PostgreSQL left invalid", slog.Any("err", err))
			}

			// The workspace's address is the tenant's at roster (D86), taken
			// again as roster has it now: a tenant renamed there is the
			// workspace's address from this start on. Said, and served over:
			// a roster that cannot be asked signs nobody in either, which is
			// what an operator looks at first.
			if was, err := s.Follow(ctx); err != nil {
				log.From(ctx).WarnContext(ctx, "identity: the workspace's address could not be taken from roster", slog.Any("err", err))
			} else if was != "" {
				log.From(ctx).InfoContext(ctx, "identity: the workspace is at the tenant's address at roster", slog.String("was", was))
			}

			l, err := net.Listen("tcp", c.Server.ListenAddr())
			if err != nil {
				return err
			}

			log.From(ctx).InfoContext(ctx, "grpc", slog.String("addr", l.Addr().String()))

			// The background work and the server, together: whichever stops
			// first stops the other. A loop that keeps running under a server
			// that is going down is a process that will not exit, and a server
			// that goes on answering after its outbox drain has died is one
			// that accepts writes it will never publish.
			return together(ctx, cmd.ShutdownLimit,
				func(ctx context.Context) error { return spin.Run(ctx, slices.Values(s.Spin), spin.WithLease(lease)) },
				func(ctx context.Context) error { return s.Serve(ctx, *c, l) })
		}),
	}
}

// together runs the loops and the server until either stops, stops the other,
// and answers when both have, with what the first to fail said.
//
// Both are told to stop at the same moment, so what they take is beside each
// other and not one after another. The server bounds its own (`cmd.Server.Serve`), and
// nothing bounds the loops': each is to return when its context ends, and one
// that is in the middle of something which does not look at it -- a mail server
// that took a connection and says nothing -- returns when that does. So they are
// waited for `limit` after they were told, which is what the server may take,
// and left behind after it: whatever a loop was at is what a process that died
// there would have left, and each is written to be run again after that.
func together(ctx context.Context, limit time.Duration, loops, serve func(context.Context) error) error {
	g, ctx := errgroup.WithContext(ctx)
	g.Go(func() error { return serve(ctx) })
	g.Go(func() error {
		ended := make(chan error, 1)
		go func() { ended <- loops(ctx) }()

		select {
		case err := <-ended:
			return err
		case <-ctx.Done():
		}

		select {
		case err := <-ended:
			return err
		case <-time.After(limit):
			after := context.WithoutCancel(ctx)
			log.From(after).WarnContext(after, "stopping: a background loop did not end, and is left where it is", slog.Duration("limit", limit))
			return nil
		}
	})

	return g.Wait()
}
