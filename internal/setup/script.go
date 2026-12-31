package setup

import (
	"bufio"
	"context"
	"database/sql"
	"fmt"
	"io"
	"strings"
)

// Script writes every row of db, a SQLite, as one SQL script that puts them
// into a database with the same tables and nothing in them.
//
// The sandbox starts on the demo this way (`wasm/demo`). Made there, call by
// call, it takes a browser minutes: each write waits for a database in another
// worker to have it on disk. As a script it is one round trip.
func Script(ctx context.Context, db *sql.DB, to io.Writer) error {
	tables, err := texts(ctx, db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
	if err != nil {
		return err
	}
	w := bufio.NewWriter(to)
	// Rows name rows of tables that come later.
	fmt.Fprintln(w, "BEGIN;\nPRAGMA defer_foreign_keys = 1;")
	for _, t := range tables {
		cols, err := texts(ctx, db, "SELECT name FROM pragma_table_info(?)", t)
		if err != nil {
			return err
		}
		for i, c := range cols {
			cols[i] = "`" + c + "`"
		}
		// SQLite's own word for each value, whatever the driver would read it as.
		rows, err := texts(ctx, db, "SELECT quote("+strings.Join(cols, ") || ',' || quote(")+") FROM `"+t+"`")
		if err != nil {
			return err
		}
		for _, r := range rows {
			fmt.Fprintf(w, "INSERT INTO `%s` (%s) VALUES (%s);\n", t, strings.Join(cols, ","), r)
		}
	}
	fmt.Fprintln(w, "COMMIT;")
	return w.Flush()
}

func texts(ctx context.Context, db *sql.DB, q string, args ...any) ([]string, error) {
	rows, err := db.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", q, err)
	}
	defer rows.Close()
	var vs []string
	for rows.Next() {
		var v string
		if err := rows.Scan(&v); err != nil {
			return nil, err
		}
		vs = append(vs, v)
	}
	return vs, rows.Err()
}
