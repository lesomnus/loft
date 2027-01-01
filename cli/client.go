package cli

import (
	"context"
	"strings"

	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/reflect/protoreflect"
	"google.golang.org/protobuf/reflect/protoregistry"
	"google.golang.org/protobuf/types/dynamicpb"

	"github.com/lesomnus/payday/pdcmd"
)

// The terminal's half of this app: everything it can do, asked of a running
// deployment as the connection in use says (design 9.16) -- a person's, over
// the address a browser reaches it at, as a member signed in from the terminal
// (`loft auth login`, D98), through the same policy and the same wall as the
// page; or an operator's, of the entry point
// with their key (D74).
//
// It is not the box's, which runs with the database where there is no server
// to ask (`loft init`, `loft migrate`); these run anywhere.

// remote is the connector of the API's commands: the connection the command
// line, the environment or the client's file names (design 9.16), to the
// workspace the deployment serves (D85).
type remote struct{}

func (remote) Connect(ctx context.Context) (pdcmd.Conn, func(), error) {
	_, c, err := chooseFor(ctx)
	if err != nil {
		return nil, nil, err
	}
	conn, err := c.dial()
	if err != nil {
		return nil, nil, err
	}
	return conn, nil, nil
}

// messageOf is a fresh message of a type: the generated one when it is linked
// in, which every one of this app's is.
func messageOf(d protoreflect.MessageDescriptor) proto.Message {
	if t, err := protoregistry.GlobalTypes.FindMessageByName(d.FullName()); err == nil {
		return t.New().Interface()
	}
	return dynamicpb.NewMessage(d)
}

// kebab is a method's name as a command: `SetRole` is `set-role`.
func kebab(v string) string {
	var b strings.Builder
	for i, r := range v {
		if r >= 'A' && r <= 'Z' {
			if i > 0 {
				b.WriteByte('-')
			}
			b.WriteRune(r + ('a' - 'A'))
			continue
		}
		b.WriteRune(r)
	}
	return b.String()
}
