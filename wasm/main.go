//go:build js && wasm

// Command wasm is Loft in the page that draws it, with the demo's people and
// things in it: what Nox Studio shows the pages on when no server is named
// (`ts/studio/sandbox.ts`, docs/dev/studio.md).
//
//	go tool pd sandbox build -o ts/studio/.sandbox .
//	go run ./wasm/demo ts/studio/.sandbox/demo.sql
//
// The first builds it, and refuses to where it would link what a page cannot
// use: a database driver of a process's, the migration engine. The second
// writes the demo's rows, which this loads. `scripts/sandbox.sh` runs both.
//
// The services, the stack, the wall and what a call goes through are the
// process's ([cmd.Build], [cmd.Server.Chain]). What differs is written here:
//
//   - SQLite is in a worker, and calls arrive over a message port. With
//     `PAYDAY_SANDBOX_DIR`, which the page starts this with, the database is a
//     file in the browser's private file system and outlives this program;
//     without it, everything goes with the page.
//   - **Whoever a call says it is from is believed** ([auth.Plain]). The page
//     runs this server, so there is nobody here to keep anything from. Nothing
//     but a page may ever serve this.
//   - The roster in this process is in memory, whatever is kept beside it, so
//     its people are put back at each start ([setup.Again]).
//   - Attachments are in memory, no mail is sent, nothing is billed, and there
//     is no issuer: an unsaid configuration has none of them.
package main

import (
	"bytes"
	"context"
	"database/sql"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"slices"
	"syscall/js"

	// The zone a workspace tells its dates in: a browser has no zoneinfo for
	// Go to read.
	_ "time/tzdata"

	drpc "github.com/lesomnus/grpc-dgram"
	"github.com/lesomnus/grpc-dgram/transport/jsport"

	"github.com/lesomnus/payday/auth"
	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/config/dbsqlite3wasm"
	"github.com/lesomnus/payday/spin"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/setup"
	"github.com/lesomnus/loft/server/storage"
	"github.com/lesomnus/loft/wasm/schema"
)

// DemoUrl is the variable the page says the demo's rows in: the address of the
// script `wasm/demo` wrote.
const DemoUrl = "LOFT_DEMO_URL"

func main() {
	if err := run(context.Background()); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context) error {
	dsn, err := dbsqlite3wasm.SandboxDsn(os.Getenv(dbsqlite3wasm.SandboxDir))
	if err != nil {
		return err
	}
	c := cmd.Config{
		// One connection, because the engine is one thread in a worker: a
		// second only finds the database locked.
		Db:    config.DbConfig{Driver: "sqlite3-wasm", Dsn: dsn, MaxOpenConns: 1},
		Watch: config.WatchConfig{Broker: config.BrokerMemory},
		Spin:  config.SpinConfig{Lease: config.LeaseLocal},
		Files: &storage.Memory{},
	}
	ctx, done, err := cmd.Telemetry(ctx, &c)
	if err != nil {
		return err
	}
	defer done()

	lease, err := c.Spin.Build(ctx, c.Db)
	if err != nil {
		return err
	}
	s, err := cmd.Build(ctx, c)
	if err != nil {
		return err
	}
	defer s.Close()

	// The first start on this database makes the tables and puts the demo in,
	// and a later one finds both. No database outlives the build that made it:
	// the page starts a new, empty one for a module it has not seen.
	empty, err := dbsqlite3wasm.Empty(ctx, s.Db)
	if err != nil {
		return err
	}
	if empty {
		say("데모 데이터를 넣는 중")
		if err := schema.Load(ctx, s.Db); err != nil {
			return err
		}
		if err := demo(ctx, s.Db, os.Getenv(DemoUrl)); err != nil {
			return err
		}
	}
	say("데모의 사람들을 불러오는 중")
	if err := setup.Again(ctx, s); err != nil {
		return err
	}

	s.Auth = auth.Plain()
	chain, err := s.Chain(ctx, c)
	if err != nil {
		return err
	}
	opts := []drpc.ServerOption{
		drpc.ChainUnaryInterceptor(chain.Unary...),
		drpc.ChainStreamInterceptor(chain.Stream...),
	}
	for _, h := range chain.Stats {
		opts = append(opts, drpc.WithStatsHandler(h))
	}
	gw := jsport.NewGateway()
	srv := drpc.NewServer(gw, opts...)
	app.RegisterServer(srv, s.Walled)
	app.RegisterPaymentServiceServer(srv, s.Payment)

	go func() {
		if err := spin.Run(ctx, slices.Values(s.Spin), spin.WithLease(lease)); err != nil {
			log.Fatal(err)
		}
	}()

	// Serving is what tells the page this is ready, so it is last.
	return gw.Serve(ctx, srv)
}

// demo puts in the rows `wasm/demo` wrote, which the page serves at url.
func demo(ctx context.Context, db *sql.DB, url string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("%s: %w", DemoUrl, err)
	}
	defer res.Body.Close()
	script, err := io.ReadAll(res.Body)
	if err != nil {
		return fmt.Errorf("%s: %w", DemoUrl, err)
	}
	// A dev server answers an address it has no file at with a page.
	if res.StatusCode != http.StatusOK || !bytes.HasPrefix(script, []byte("BEGIN;")) {
		return fmt.Errorf("%s: %s: no script of the demo's rows there: %s", DemoUrl, url, res.Status)
	}
	if _, err := db.ExecContext(ctx, string(script)); err != nil {
		return fmt.Errorf("the demo's rows: %w", err)
	}
	return nil
}

// say is told to whoever waits for this to start.
func say(message string) {
	js.Global().Call("postMessage", map[string]any{"paydayStartup": map[string]any{"message": message}})
}
