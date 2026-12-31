//go:build !js

package offboard

import "github.com/lesomnus/loft/internal/ent/migrate"

// tables is ent's schema. The package it is read from links the migration
// engine, which is why the sandbox has none of this.
func tables() ([]tableOf, error) {
	vs := make([]tableOf, 0, len(migrate.Tables))
	for _, t := range migrate.Tables {
		v := tableOf{name: t.Name, nullable: map[string]bool{}}
		for _, c := range t.Columns {
			v.nullable[c.Name] = c.Nullable
		}
		for _, fk := range t.ForeignKeys {
			v.refs = append(v.refs, fk.RefTable.Name)
		}
		vs = append(vs, v)
	}
	return vs, nil
}
