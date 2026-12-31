//go:build !js

package cmd

import (
	// The exporter a collector is reached with. mkot knows an exporter by the
	// name a package registers, and without this one an `otel:` naming
	// `otlp` is refused at start: what is left is the pretty exporter, and so
	// stderr. A page has no collector to reach, and carries none of it.
	_ "github.com/lesomnus/mkot/otlp"
)
