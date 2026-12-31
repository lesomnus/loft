package offboard

// tableOf is what a purge and a restore read of a table in ent's schema.
type tableOf struct {
	name string
	// nullable is its columns, and whether each takes no value.
	nullable map[string]bool
	// refs is the tables its foreign keys point at.
	refs []string
}
