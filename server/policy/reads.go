package policy

import (
	"slices"

	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"

	app "github.com/lesomnus/loft"
)

// written is what everybody signed in may call and is no read: their own
// notifications, marked and set. A method of the kind that is given to
// everybody is written here, and a test asks which it is.
var written = map[string]bool{
	app.NotificationService_MarkRead_FullMethodName: true,
	app.NotificationService_SetMail_FullMethodName:  true,
}

// Reads is what `loft auth login --allow read` asks for, in order: every
// method of the schema that only reads and that each role Loft ships holds,
// for a terminal handed to an assistant that may look and not touch (D33).
//
// Each role, since roster narrows a sign-in to methods its person holds and
// refuses it whole over one they do not: a set with the trail in it, which is
// an admin's and an auditor's, would be nobody else's. Those reads are asked
// for by name beside it.
//
// They are the generated services' own names and not patterns, so a read added
// to the schema is one from the release that gives it to everybody, and a
// sign-in already made does not grow.
func Reads() []string {
	out := []string{}
	protoregistry.GlobalFiles.RangeFilesByPackage("loft", func(f protoreflect.FileDescriptor) bool {
		for i := range f.Services().Len() {
			s := f.Services().Get(i)
			for j := range s.Methods().Len() {
				m := "/" + string(s.FullName()) + "/" + string(s.Methods().Get(j).Name())
				if first[m].min == read && !written[m] {
					out = append(out, m)
				}
			}
		}
		return true
	})
	slices.Sort(out)
	return out
}
