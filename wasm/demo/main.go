//go:build !js

// Command demo writes the rows the sandbox starts with: what `loft init
// --demo` makes, on a database of its own that is gone when it ends, as a SQL
// script (`setup.Script`).
//
//	go run ./wasm/demo ts/studio/.sandbox/demo.sql
//
// Nobody in it has a password, since nobody signs in to a sandbox by one. Its
// days are told from now, so it is written anew each time rather than kept.
package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"

	"github.com/lesomnus/otx"
	"github.com/lesomnus/payday/config"
	_ "github.com/lesomnus/payday/config/dbsqlite3"

	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/internal/setup"
	"github.com/lesomnus/loft/wasm/schema"
)

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: demo FILE")
		os.Exit(2)
	}
	if err := run(context.Background(), os.Args[1]); err != nil {
		fmt.Fprintln(os.Stderr, "demo:", err)
		os.Exit(1)
	}
}

func run(ctx context.Context, to string) error {
	dir, err := os.MkdirTemp("", "loft-demo-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)

	// Somebody waits for this at each `npm run studio`, and is told what failed
	// and not each call that did not.
	slog.SetDefault(slog.New(slog.DiscardHandler))
	ctx = otx.Into(ctx, otx.New())

	s, err := cmd.Build(ctx, cmd.Config{
		Db: config.DbConfig{
			Driver: "sqlite3",
			Dsn:    "file:" + filepath.Join(dir, "loft.db") + "?_pragma=foreign_keys(1)&_pragma=synchronous(off)",
		},
		Watch: config.WatchConfig{Broker: config.BrokerMemory},
	})
	if err != nil {
		return err
	}
	defer s.Close()
	if err := schema.Load(ctx, s.Db); err != nil {
		return err
	}
	t, p, _, err := s.Identity.MakeTenant(ctx, "Loft 데모", identity.RosterAdministrator, "관리자")
	if err != nil {
		return err
	}
	if _, err := setup.PutUp(ctx, s, setup.Workspace{
		Tenant: t, Name: t.Name, Owner: p, Person: p.Name,
		Demo: true,
		Say:  func(string, ...any) {},
	}); err != nil {
		return err
	}

	f, err := os.Create(to)
	if err != nil {
		return err
	}
	if err := setup.Script(ctx, s.Db, f); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}
