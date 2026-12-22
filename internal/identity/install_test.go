package identity

import (
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// TestTheInstallStepsGiveLoftWhatItAsks: how a roster operator installs Loft
// is written out where they read it, and run by CI's `bundle` step. Every
// `app install` there is of Loft's document, and never of lists copied out of
// it; and each `k=` is [AgentMethods], what `roster key add --allow "$k"` lets
// the key call: no more and no less. Short of one, and a call is refused for
// want of `HolderService/Reaches`, or `loft init` fails at roster writing the
// roles Loft ships (D89); more is a method Loft never asks for.
//
// The key's list stays written out because installing mints no key, and
// before there is one roster names a deployment's (`roster control key add
// --narrowed`), which Loft, holding one tenant's own, does not take.
func TestTheInstallStepsGiveLoftWhatItAsks(t *testing.T) {
	for _, c := range []struct {
		path string
		// file is the document, from where the steps are run.
		file string
		// key says whether it mints the key, and so writes its list out.
		key bool
	}{
		{"README.md", "deploy/roster/app.yaml", false},
		{"docs/dev/identity.md", "deploy/roster/app.yaml", true},
		{"deploy/compose/README.md", "../roster/app.yaml", true},
		{"deploy/k8s/README.md", "deploy/roster/app.yaml", true},
		{".github/workflows/ci.yaml", "../roster/app.yaml", true},
	} {
		t.Run(c.path, func(t *testing.T) {
			x := require.New(t)
			b, err := os.ReadFile("../../" + c.path)
			x.NoError(err)
			s := readSteps(string(b))

			x.NotEmpty(s.installs, "no `app install`")
			for _, l := range s.installs {
				x.Contains(l, "--file /dev/stdin", "roster's box has no file of Loft's")
				x.Contains(l, "< "+c.file)
				x.NotContains(l, "--serves", "the document says it")
				x.NotRegexp(`app install [^<]*--allow`, l, "the document says it")
				x.Regexp(`--as \S+`, l, "roster's box refuses it without who is at the shell")
			}
			// The first install names who administers Loft; one after an
			// upgrade names nobody, who would be bound again.
			x.Regexp(`app install [^<]*--administer \S+`, s.installs[0])
			x.NotContains(string(b), "/loft-app '{", "loft-app is given a release, and not a list of its own")

			if !c.key {
				return
			}
			x.NotEmpty(s.lists, "no list of the methods its key allows (`k=…`)")
			for _, l := range s.lists {
				x.ElementsMatch(AgentMethods, l, "k")
			}
			x.NotEmpty(s.keys, "no `key add`")
			for _, l := range s.keys {
				x.Regexp(`--allow "\$\{?k\}?"`, l)
				x.Regexp(`--as \S+`, l, "roster's box refuses it without who is at the shell")
			}
		})
	}
}

// listLine is a line of the shell variable the steps build the key's list in:
// `k=/roster…` begins one, and `k=$k,…` goes on with it.
var listLine = regexp.MustCompile(`^\s*k=(\$\{?k\}?,)?(.*)$`)

// steps is what a document says to run at roster.
type steps struct {
	// lists is every list of methods for a key, as it stands at the end of
	// the lines building it.
	lists [][]string
	// installs and keys are the `app install` and `key add` commands, with the
	// line after where one goes on (`\`).
	installs, keys []string
}

func readSteps(doc string) steps {
	out := steps{}
	unquote := strings.NewReplacer(`'`, "", `"`, "")
	lines := strings.Split(doc, "\n")
	for i, line := range lines {
		if m := listLine.FindStringSubmatch(line); m != nil {
			v := []string{}
			for _, s := range strings.Split(unquote.Replace(m[2]), ",") {
				if s = strings.TrimSpace(s); s != "" {
					v = append(v, s)
				}
			}
			if n := len(out.lists); m[1] != "" && n > 0 {
				out.lists[n-1] = append(out.lists[n-1], v...)
			} else {
				out.lists = append(out.lists, v)
			}
			continue
		}
		whole := line
		if strings.HasSuffix(strings.TrimSpace(line), `\`) && i+1 < len(lines) {
			whole += " " + lines[i+1]
		}
		switch {
		case strings.Contains(line, "app install --"):
			out.installs = append(out.installs, whole)
		case strings.Contains(line, "key add --") && strings.Contains(whole, "--holder loft"):
			out.keys = append(out.keys, whole)
		}
	}
	return out
}
