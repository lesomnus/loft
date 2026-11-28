package identity

import (
	"encoding/json"
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// TestTheInstallStepsGiveLoftWhatItAsks: the lists an external roster
// installs Loft with, and the tenant's key, are written out where an
// operator reads them -- the identity guide and both deployments' READMEs --
// and run by CI's `bundle` step. Each `m=` there is [AllowMethods], the role
// of roster's `roster app install --allow "$m"` writes, and each `k=` is
// [AgentMethods], what `roster key add --allow "$k"` lets the key call: no
// more and no less. Short of either, and a call is refused for want of
// `HolderService/Reaches`, or `loft init` fails at roster writing the roles
// Loft ships (D89); more is a method Loft never asks for. Loft's own methods
// are `--serves '/loft.*/*'`, never a method of roster's role.
func TestTheInstallStepsGiveLoftWhatItAsks(t *testing.T) {
	for _, path := range []string{
		"../../docs/dev/identity.md",
		"../../deploy/compose/README.md",
		"../../deploy/k8s/README.md",
		"../../.github/workflows/ci.yaml",
	} {
		t.Run(strings.TrimPrefix(path, "../../"), func(t *testing.T) {
			x := require.New(t)
			b, err := os.ReadFile(path)
			x.NoError(err)
			s := readSteps(string(b))
			x.NotEmpty(s.lists["m"], "no list of the methods Loft is installed with (`m=…`)")
			x.NotEmpty(s.lists["k"], "no list of the methods its key allows (`k=…`)")
			for _, l := range s.lists["m"] {
				x.ElementsMatch(AllowMethods, l, "m")
			}
			for _, l := range s.lists["k"] {
				x.ElementsMatch(AgentMethods, l, "k")
			}
			for _, l := range s.patches {
				x.ElementsMatch(AllowMethods, l, "role patch")
			}
			x.NotEmpty(s.installs, "no `app install`")
			for _, l := range s.installs {
				x.Regexp(`--allow "\$\{?m\}?"`, l)
				x.Contains(l, `--serves '/loft.*/*'`)
				x.Regexp(`--administer \S+`, l)
				x.Regexp(`--as \S+`, l, "roster's box refuses it without who is at the shell")
			}
			x.NotEmpty(s.keys, "no `key add`")
			for _, l := range s.keys {
				x.Regexp(`--allow "\$\{?k\}?"`, l)
				x.Regexp(`--as \S+`, l, "roster's box refuses it without who is at the shell")
			}
		})
	}
}

var (
	// listLine is a line of a shell variable the steps build a list in:
	// `m=/roster…` begins one, and `m=$m,…` goes on with it; `k=$m,…` begins
	// the key's with the install's.
	listLine = regexp.MustCompile(`^\s*([mk])=(\$\{?([mk])\}?,)?(.*)$`)
	// patchLine is `roster role patch` of Loft's install role, which is given
	// the whole list.
	patchLine = regexp.MustCompile(`role patch @\S+/loft-app '(\{.*\})'`)
)

// steps is what a document says to run at roster.
type steps struct {
	// lists is every list of methods by the variable it is built in, as it
	// stands at the end of each run of lines building it.
	lists map[string][][]string
	// patches is each list `roster role patch` gives the install's role.
	patches [][]string
	// installs and keys are the `app install` and `key add` commands, with the
	// line after where one goes on (`\`).
	installs, keys []string
}

func readSteps(doc string) steps {
	out := steps{lists: map[string][][]string{}}
	unquote := strings.NewReplacer(`'`, "", `"`, "")
	vars := map[string][]string{}
	last := ""
	lines := strings.Split(doc, "\n")
	for i, line := range lines {
		if m := listLine.FindStringSubmatch(line); m != nil {
			name, from := m[1], m[3]
			v := []string{}
			if from != "" {
				v = append(v, vars[from]...)
			}
			for _, s := range strings.Split(unquote.Replace(m[4]), ",") {
				if s = strings.TrimSpace(s); s != "" {
					v = append(v, s)
				}
			}
			vars[name] = v
			if from == name && last == name {
				ls := out.lists[name]
				ls[len(ls)-1] = v
			} else {
				out.lists[name] = append(out.lists[name], v)
			}
			last = name
			continue
		}
		last = ""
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
		if m := patchLine.FindStringSubmatch(line); m != nil {
			var v struct {
				Methods []string `json:"methods"`
			}
			if err := json.Unmarshal([]byte(m[1]), &v); err == nil {
				out.patches = append(out.patches, v.Methods)
			}
		}
	}
	return out
}
