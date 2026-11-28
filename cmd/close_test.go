package cmd_test

import (
	"context"
	"sync/atomic"
	"testing"

	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdtest"
	"github.com/lesomnus/payday/watch"
	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/cmd"
)

// countedBroker is the memory broker, saying how many times it was closed:
// what a broker with connections of its own (`watch.broker: postgres`, a
// listener and a publisher outside the pool) lets go of when it is.
type countedBroker struct {
	watch.Broker
	closed atomic.Int32
}

func (b *countedBroker) Close() error {
	b.closed.Add(1)
	if c, ok := b.Broker.(interface{ Close() error }); ok {
		return c.Close()
	}
	return nil
}

// countedBrokers is every broker `watch.broker: counted` built, in order.
var countedBrokers = func() chan *countedBroker {
	made := make(chan *countedBroker, 16)
	config.RegisterBroker("counted", func(context.Context, config.WatchConfig, config.DbConfig) (watch.Broker, error) {
		b := &countedBroker{Broker: watch.Memory()}
		made <- b
		return b, nil
	})
	return made
}()

func countedConfig(t *testing.T) cmd.Config {
	c := cmd.Config{}
	c.Db.Driver, c.Db.Dsn = pdtest.DB(t)
	c.Watch.Broker = "counted"
	c.App.Files = t.TempDir()
	c.Auth.Roster.Db.Driver, c.Auth.Roster.Db.Dsn = pdtest.DB(t)
	return c
}

// TestClosingAServerClosesItsBroker: a server's Watch is built on a broker,
// and Close closed the pool and left the broker, which on `watch.broker:
// postgres` held two connections outside the pool until the process ended
// (lesomnus/payday#323). And a Build that failed once the broker was made
// gave nothing back for anybody to close.
func TestClosingAServerClosesItsBroker(t *testing.T) {
	ctx := context.Background()

	t.Run("a server closed", func(t *testing.T) {
		x := require.New(t)
		s, err := cmd.Build(ctx, countedConfig(t))
		x.NoError(err)
		b := <-countedBrokers
		x.Zero(b.closed.Load())
		x.NoError(s.Close())
		x.Equal(int32(1), b.closed.Load(), "the server's broker outlived it")
	})

	t.Run("a server that could not be built", func(t *testing.T) {
		x := require.New(t)
		c := countedConfig(t)
		// Refused after the broker is made: nobody could sign in.
		c.Auth.SsoOnly = true
		_, err := cmd.Build(ctx, c)
		x.ErrorContains(err, "auth.sso_only")
		b := <-countedBrokers
		x.Equal(int32(1), b.closed.Load(), "a Build that failed kept the broker it made")
	})
}
