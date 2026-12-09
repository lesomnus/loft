package cmd_test

import (
	"context"
	"testing"
	"time"

	"github.com/lesomnus/payday/auth/authsession"
	"github.com/lesomnus/payday/frame"
	"github.com/lesomnus/payday/pdid"
	"github.com/stretchr/testify/require"

	app "github.com/lesomnus/loft"
	entsession "github.com/lesomnus/loft/internal/ent/session"
	"github.com/lesomnus/loft/internal/moment"
	"github.com/lesomnus/loft/server/pd"
	"github.com/lesomnus/loft/server/session"
)

// TestATimeLoftWritesItselfIsWhatTheDatabaseKeeps: the generated store cuts
// every time it writes to the microsecond (lesomnus/payday#324), as
// PostgreSQL keeps it, and what Loft writes past the store, through ent, is
// cut the same (internal/moment): on SQLite, which keeps nanoseconds, a row
// it wrote held digits no deployment on PostgreSQL would, and a session read
// back was not the session written. A row for each kind of write, each
// stamped by a clock with nanoseconds in it.
func TestATimeLoftWritesItselfIsWhatTheDatabaseKeeps(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	// A moment with nanoseconds, never on a microsecond.
	odd := time.Date(2026, 11, 28, 12, 0, 0, 123456789, time.UTC)
	kept := func(at time.Time) bool { return at.Equal(moment.Of(at)) }

	for _, c := range []struct {
		name  string
		write func(t *testing.T) []time.Time
	}{
		{"a session, and the deadlines it was handed", func(t *testing.T) []time.Time {
			kim := w.holder("kim", "member")
			_, _, err := w.s.Sessions.Mint(ctx, authsession.Session{
				Id: w.memberId(kim).String(), Grant: frame.Whole(),
				Expires: odd.Add(time.Hour), Idle: odd.Add(time.Minute),
			})
			require.NoError(t, err)
			v, err := w.s.Ent.Session.Query().Where(entsession.Holder(w.memberId(kim).Uuid())).Only(ctx)
			require.NoError(t, err)
			require.Equal(t, moment.Of(odd.Add(time.Hour)), v.DateExpired.UTC(), "what the row says the session ends at")
			return []time.Time{*v.DateExpired, *v.DateIdle, v.DateCreated, v.DateUpdated}
		}},
		{"a sign-in that failed", func(t *testing.T) []time.Time {
			f := session.Failures{Db: w.s.Ent, Now: func() time.Time { return odd }}
			require.NoError(t, f.Fail(ctx, session.Subject("192.0.2.1", "nobody")))
			v, err := w.s.Ent.SignInFailure.Query().Only(ctx)
			require.NoError(t, err)
			return []time.Time{v.DateCreated}
		}},
		{"a document gone stale", func(t *testing.T) []time.Time {
			tenant, err := pdid.From(w.tenant.GetId())
			require.NoError(t, err)
			// payday's queue writes a line only for a deployment with an
			// engine: this one names none, so its content is told it has.
			content := w.s.Deps.Audit
			content.Search = true
			require.NoError(t, pd.SearchTenantErased(ctx, w.s.Ent, content, tenant))
			vs, err := w.s.Ent.SearchStale.Query().All(ctx)
			require.NoError(t, err)
			out := []time.Time{}
			for _, v := range vs {
				out = append(out, v.DateCreated)
			}
			return out
		}},
		{"the tree's lock and a tag's counter", func(t *testing.T) []time.Time {
			assets := app.NewAssetServiceClient(w.conn)
			room, err := assets.Add(w.owner, app.AssetAddRequest_builder{Name: "회의실", Kind: "space"}.Build())
			require.NoError(t, err)
			laptop, err := assets.Add(w.owner, app.AssetAddRequest_builder{Name: "노트북", Kind: "item"}.Build())
			require.NoError(t, err)
			_, err = assets.Move(w.owner, app.AssetMoveRequest_builder{Ref: app.AssetById(laptop.GetId()), To: app.AssetById(room.GetId())}.Build())
			require.NoError(t, err)
			out := []time.Time{}
			locks, err := w.s.Ent.TreeLock.Query().All(ctx)
			require.NoError(t, err)
			require.NotEmpty(t, locks)
			for _, v := range locks {
				out = append(out, v.DateCreated, v.DateUpdated)
			}
			counters, err := w.s.Ent.TagCounter.Query().All(ctx)
			require.NoError(t, err)
			for _, v := range counters {
				out = append(out, v.DateCreated, v.DateUpdated)
			}
			return out
		}},
	} {
		t.Run(c.name, func(t *testing.T) {
			ats := c.write(t)
			require.NotEmpty(t, ats)
			for _, at := range ats {
				require.True(t, kept(at), "%s is kept to the nanosecond", at.Format(time.RFC3339Nano))
			}
		})
	}
}
