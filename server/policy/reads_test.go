package policy

import (
	"slices"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
)

// TestReadIsEveryReadEverybodyHolds: each method of the schema that every role
// holds is a read, by its verb, or one of the writes named here; and `--allow
// read` is the reads, all of them and nothing else. A method of a verb this
// does not know has to be said which it is before it is given to everybody.
func TestReadIsEveryReadEverybodyHolds(t *testing.T) {
	verbs := []string{
		"Get", "List", "Watch", "Search", "Me", "Inbox",
		"Timeline", "QueryAt", "Diff", "Report", "Calendar", "Availability", "Resolve", "Url",
	}
	writes := []string{"/loft.NotificationService/MarkRead", "/loft.NotificationService/SetMail"}

	x := require.New(t)
	want := []string{}
	protoregistry.GlobalFiles.RangeFilesByPackage("loft", func(f protoreflect.FileDescriptor) bool {
		for i := range f.Services().Len() {
			s := f.Services().Get(i)
			for j := range s.Methods().Len() {
				verb := string(s.Methods().Get(j).Name())
				m := "/" + string(s.FullName()) + "/" + verb
				everybodys := !slices.ContainsFunc(Roles, func(r Role) bool { return !slices.Contains(r.Methods, m) })
				if !everybodys || slices.Contains(writes, m) {
					continue
				}
				x.Contains(verbs, verb, "%s is everybody's: say whether it reads", m)
				want = append(want, m)
			}
		}
		return true
	})
	slices.Sort(want)
	x.Equal(want, Reads())
	x.Greater(len(want), 40)
	for _, m := range want {
		x.False(strings.Contains(m, "*"), m)
	}
}
