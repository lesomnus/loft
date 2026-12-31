//go:build !js

package identity

import (
	"errors"
	"os"
	"path/filepath"

	"github.com/lesomnus/payday/config"
)

// embeddedDb is the database of the roster in this process: the one the
// configuration names, or `roster.db` beside Loft's own.
func embeddedDb(db config.DbConfig, stateDir string) (config.DbConfig, error) {
	if db.Driver == "" {
		if stateDir == "" {
			return db, errors.New("auth.roster.db: the roster in this process needs a database, and there is no directory to put one in")
		}
		if err := os.MkdirAll(stateDir, 0o700); err != nil {
			return db, err
		}
		db.Driver = "sqlite3"
		db.Dsn = "file:" + filepath.Join(stateDir, DbFile) + "?_pragma=foreign_keys(1)&_pragma=journal_mode(wal)&_pragma=busy_timeout(10000)"
	}
	// Brought into this build's shape as it opens, always, whatever
	// `auth.roster.db` says: it is Loft's own to keep, and nobody runs roster's
	// commands on it.
	db.Migrate = true

	return db, nil
}
