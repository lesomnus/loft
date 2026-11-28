// Package moment is a time as Loft's database keeps it, for the rows Loft
// writes itself.
//
// The generated store cuts every time it writes to the microsecond, in UTC, on
// every database (lesomnus/payday#324): PostgreSQL's `timestamptz` keeps no
// more, and SQLite under payday keeps nanoseconds, so a time written with them
// was one thing on a checkout and another on a deployment. What Loft writes
// past the store, straight through ent -- a session, a terminal's sign-in, a
// sign-in that failed, a notice's mail, the tree's lock and a tag's counter,
// a search document gone stale, levyan's notices, an import's event -- is not
// the store's, and goes through [Of] for the same reason: a time Loft stores
// is the time a read gives back, wherever it runs.
//
// Only what is written. A comparison does not use it: a `Where(...LT(now))`
// or an expiry tested against the clock is made with the time as it is, so
// that a row stored before this, which on SQLite can hold nanoseconds, is
// read and found as it is. The domain layer's moment (`Tx.now`) is this
// already, so what it hands the servers is what they store.
//
// lesomnus/roster#653 is the model.
package moment

import "time"

// Of is `at` as the database keeps it: in UTC, to the microsecond. For a time
// Loft writes to a row itself, a stamp or a time handed in or computed; never
// for one it compares.
func Of(at time.Time) time.Time { return at.UTC().Truncate(time.Microsecond) }

// Now is the clock's time as [Of] keeps it.
func Now() time.Time { return Of(time.Now()) }
