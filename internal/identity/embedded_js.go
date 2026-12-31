//go:build js

package identity

import "github.com/lesomnus/payday/config"

// embeddedDb is nothing in the sandbox (`wasm`): roster keeps one of its own in
// memory there, new at each start, and takes no other.
func embeddedDb(config.DbConfig, string) (config.DbConfig, error) {
	return config.DbConfig{}, nil
}
