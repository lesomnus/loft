//go:build js

package offboard

import "errors"

// tables is not there in the sandbox (`wasm`), whose module carries no
// migration engine: a workspace is destroyed, taken out and put back by an
// operator, who has no door to a page.
func tables() ([]tableOf, error) {
	return nil, errors.New("a workspace is not destroyed, exported or imported in a sandbox")
}
