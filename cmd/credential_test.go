package cmd_test

import (
	"context"
	"testing"

	"github.com/lesomnus/payday/auth"
	"github.com/lesomnus/payday/auth/authsession"
	"github.com/lesomnus/payday/frame"
	"google.golang.org/grpc"
	"google.golang.org/grpc/metadata"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/server/pd"
)

// TestASessionSaysWhichSessionItIs: the store answers a session with the
// identifier of its row, which is what a call made with it carries as the
// credential it came with (`frame.Frame.CredentialId`) -- the row's, of the
// session kind, and not the fresh one `Mint` hands the store, which is kept
// nowhere -- and nothing of the cookie.
func TestASessionSaysWhichSessionItIs(t *testing.T) {
	w := newHosted(t)
	x := w.x
	ctx := context.Background()

	h := w.holder("kim", "member")
	minted, c, err := w.s.Sessions.Mint(ctx, authsession.Session{Id: w.memberId(h).String(), Grant: frame.Whole()})
	x.NoError(err)
	row := w.rowOf(c)

	v, err := w.s.Lifecycle.Sessions.Get(ctx, c.Value)
	x.NoError(err)
	x.Equal(row.Id[:], v.CredentialId, "the store does not say which session it answered")
	x.NotEqual(minted.CredentialId, v.CredentialId, "what Mint made up is of no kind")
	x.NotContains(string(v.CredentialId), c.Value)

	door := auth.InterceptorUnary(pd.App, w.s.Auth, cmd.Resolver(w.s.Ungated), auth.PublicDefault)
	var f *frame.Frame
	_, err = door(metadata.NewIncomingContext(ctx, metadata.Pairs("cookie", c.Name+"="+c.Value)), nil,
		&grpc.UnaryServerInfo{FullMethod: app.PartyService_Me_FullMethodName},
		func(ctx context.Context, _ any) (any, error) {
			f = frame.Must(ctx)
			return nil, nil
		})
	x.NoError(err)
	x.Equal(row.Id[:], f.CredentialId(), "a call made with a session does not say which session")
}
