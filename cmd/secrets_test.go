package cmd_test

import (
	"context"
	"crypto/sha256"
	"testing"
	"time"

	"github.com/lesomnus/payday/auth/authsession"
	"github.com/lesomnus/payday/pdid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/server/pd"
)

// TestARowPutPastTheServersSignsNobodyIn: a session's key is kept as
// an HMAC under a key the database does not hold
// (`session.KeyFrom`, of `app.signing_key`). So a row somebody who may only
// write the database puts there for a key of their own -- its SHA-256, as rows
// were kept before -- signs nobody in; a row the servers made does.
func TestARowPutPastTheServersSignsNobodyIn(t *testing.T) {
	w := newHosted(t)
	x := w.x
	ctx := context.Background()

	h := w.holder("kim", "member")
	member := w.memberId(h)
	me := func(cookie string) codes.Code {
		_, err := app.NewPartyServiceClient(w.conn).Me(metadata.AppendToOutgoingContext(ctx, "cookie", cookie), &app.PartyMeRequest{})
		return status.Code(err)
	}
	row := func(key string, secret []byte) {
		now := time.Now()
		x.NoError(w.s.Ent.Session.Create().
			SetId(pdid.New(pd.SessionDomain).Uuid()).
			SetHolder(member.Uuid()).
			SetSecret(secret).
			SetGrant([]byte("whole")).
			SetDateIdle(now.Add(time.Hour)).
			SetDateExpired(now.Add(time.Hour)).
			SetDateCreated(now).
			SetDateUpdated(now).
			Exec(ctx))
	}

	// A session the server made.
	x.Equal(codes.OK, me(cookieOf(w.session(h))))
	_, c, err := w.s.Sessions.Mint(ctx, authsession.Session{Id: member.String()})
	x.NoError(err)
	sum := sha256.Sum256([]byte(c.Value))
	x.NotEqual(sum[:], w.rowOf(c).Secret, "kept as nothing a writer of the table could work out")

	// One put there past the servers, for a key its writer knows.
	known := "a key somebody who may write the database made up"
	known2 := sha256.Sum256([]byte(known))
	row(known, known2[:])
	x.Equal(codes.Unauthenticated, me(authsession.DefaultCookie+"="+known), "a row kept as the SHA-256 of a known key")
}
