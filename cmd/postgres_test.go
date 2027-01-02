package cmd_test

import (
	"maps"
	"os"
	"regexp"
	"slices"
	"testing"

	"github.com/stretchr/testify/require"
)

// postgresTags are the PostgreSQLs these files run Loft on, by file: the
// deployment on one host, what CI tests on, and the cluster's rig.
func postgresTags(t *testing.T) map[string][]string {
	t.Helper()
	// Not `@postgres:5432`, which is where one answers.
	image := regexp.MustCompile(`(?m)(?:^|\s)postgres:([0-9][\w.-]*)`)
	vs := map[string][]string{}
	for _, f := range []string{"deploy/compose/compose.yaml", ".github/workflows/ci.yaml", "scripts/cluster.sh"} {
		b, err := os.ReadFile("../" + f)
		require.NoError(t, err)
		tags := map[string]bool{}
		for _, m := range image.FindAllStringSubmatch(string(b), -1) {
			tags[m[1]] = true
		}
		require.NotEmpty(t, tags, "%s names no PostgreSQL this finds", f)
		vs[f] = slices.Sorted(maps.Keys(tags))
	}
	return vs
}

// TestWhatIsTestedOnIsWhatIsDeployed (loft#397): one PostgreSQL in every file
// that names one. Renovate moved compose.yaml's alone once, and what people
// run was then tested by nothing but the bundle coming up.
//
// Until the owner says which of the two it is to be, the difference there is
// the one it may have, and is skipped over and not passed. Once they agree
// this passes as it is, and `open` is to be deleted.
func TestWhatIsTestedOnIsWhatIsDeployed(t *testing.T) {
	open := map[string][]string{
		"deploy/compose/compose.yaml": {"19"},
		".github/workflows/ci.yaml":   {"18"},
		"scripts/cluster.sh":          {"18"},
	}
	vs := postgresTags(t)
	if maps.EqualFunc(vs, open, slices.Equal) {
		t.Skip("loft#397: compose.yaml is on 19 and the rest on 18, until it is decided which")
	}

	all := map[string]bool{}
	for _, tags := range vs {
		for _, v := range tags {
			all[v] = true
		}
	}
	require.Len(t, all, 1, "PostgreSQL is not the same in every file: %v", vs)
}
