package cmd_test

import (
	"bytes"
	"context"
	"log/slog"
	"testing"
	"time"
	"uuid"

	"github.com/lesomnus/otx/log"
	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/payday/pdtest"
	"github.com/lesomnus/z"
	entsql "github.com/protobuf-orm/ent/dialect/sql"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/ent"
	"github.com/lesomnus/loft/internal/ent/holder"
	entsession "github.com/lesomnus/loft/internal/ent/session"
	"github.com/lesomnus/loft/internal/identity"
)

// What roster says of a member is handed to [cmd.Server.Lifecycle] here as
// the stream from a roster of its own hands it (roster's
// `standing.Accounts.Follower`, whose own tests are the stream): the roster in
// this process has none.

// TestRostersWordEndsTheSessionsHere: a member roster signed out everywhere,
// suspended or erased has their sessions here ended then, rather than at each
// one's next call.
func TestRostersWordEndsTheSessionsHere(t *testing.T) {
	w := newWorld(t)
	x := w.x
	ctx := context.Background()
	me := app.NewPartyServiceClient(w.conn)
	kim := w.holder("kim", "member")
	member := w.memberId(kim)
	sessions := func() int {
		n, err := w.s.Ent.Session.Query().Where(entsession.Holder(member.Uuid())).Count(ctx)
		x.NoError(err)
		return n
	}

	before := w.signIn(kim)
	time.Sleep(20 * time.Millisecond)
	cut := time.Now()
	time.Sleep(20 * time.Millisecond)
	after := w.signIn(kim)
	x.Equal(2, sessions())

	// Signed out everywhere: what began before it, and nothing after.
	x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: member, Invalidated: cut}))
	x.Equal(1, sessions(), "the row went, not only the next call")
	_, err := me.Me(before, &app.PartyMeRequest{})
	x.Equal(codes.Unauthenticated, status.Code(err))
	_, err = me.Me(after, &app.PartyMeRequest{})
	x.NoError(err)

	// Suspended: all of them.
	x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: member, Invalidated: cut, Disabled: time.Now()}))
	x.Zero(sessions())
	_, err = me.Me(after, &app.PartyMeRequest{})
	x.Equal(codes.Unauthenticated, status.Code(err))

	// And an event says the state, so the same one again is no different.
	x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: member, Invalidated: cut, Disabled: time.Now()}))
	x.Zero(sessions())

	// The tenant closed at roster (roster#105): every session, and no
	// leaving -- closing destroys nothing, and a tenant restored there lets
	// them back.
	again := w.signIn(kim)
	x.Equal(1, sessions())
	x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: member, Closed: time.Now()}))
	x.Zero(sessions())
	_, err = me.Me(again, &app.PartyMeRequest{})
	x.Equal(codes.Unauthenticated, status.Code(err))
	kid, err := pdid.From(kim.GetId())
	x.NoError(err)
	h, err := w.s.Ent.Holder.Get(ctx, kid.Uuid())
	x.NoError(err)
	x.Nil(h.DateLeaving, "a tenant closed is nobody leaving")

	_, err = me.Me(w.owner, &app.PartyMeRequest{})
	x.NoError(err, "nobody else's")
}

// TestAnErasedMemberBeginsToLeave: a member roster erased begins to leave
// the workspace, from when roster erased them -- and one roster restored stops
// leaving, which is what roster's grace is for.
func TestAnErasedMemberBeginsToLeave(t *testing.T) {
	w := newWorld(t)
	x := w.x
	ctx := context.Background()
	kim, err := w.s.Identity.AddPerson(ctx, "kim", "Kim", pdid.Nil)
	x.NoError(err)
	here := w.here(kim, "member")
	lee := w.holder("lee", "member")
	park := w.holder("park", "member")
	leaving := func(h *app.Holder) *time.Time {
		v, err := w.s.Ent.Holder.Get(ctx, idUuid(h.GetId()))
		x.NoError(err)
		return v.DateLeaving
	}

	session := w.signIn(here)
	erased := time.Now().Add(-time.Hour).Truncate(time.Second)
	x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: kim.Id, Erased: erased}))
	require.NotNil(t, leaving(here))
	x.True(leaving(here).Equal(erased), "from when roster erased it, and not from when this heard")
	x.Nil(leaving(lee), "and nobody else")
	_, err = app.NewPartyServiceClient(w.conn).Me(session, &app.PartyMeRequest{})
	x.Equal(codes.Unauthenticated, status.Code(err), "signed in nowhere")

	// Heard again, later: it began to leave when it began.
	x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: kim.Id, Erased: time.Now()}))
	x.True(leaving(here).Equal(erased))

	// What a membership ended here already is not roster's to change.
	other := w.memberId(park)
	x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: other, Erased: erased}))
	_, err = w.s.Base.Holder().Erase(ctx, app.HolderRef_builder{Id: park.GetId()}.Build())
	x.NoError(err)

	// Restored.
	x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: kim.Id}))
	x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: other}))
	x.Nil(leaving(here))
	x.NotNil(leaving(park), "an ended membership is left as it ended")

	// What the people screen reads is the same.
	v, err := app.NewHolderServiceClient(w.conn).Get(w.owner, app.HolderGetRequest_builder{
		Ref: app.HolderRef_builder{Id: here.GetId()}.Build(),
	}.Build())
	x.NoError(err)
	x.False(v.HasDateLeaving())
}

// TestAMemberStillGoneAfterTheGraceLeaves: once the grace is over, roster is
// asked again about a member who is still leaving. One it has again was
// restored, and stops leaving; one whose grace is not over waits; and one
// roster still has nobody by leaves -- their person record pseudonymized and
// their membership ended. Nothing is handed on: who may run the workspace is
// roster's, by the roles its tenant binds there (D89).
func TestAMemberStillGoneAfterTheGraceLeaves(t *testing.T) {
	w := newWorld(t)
	x := w.x
	ctx := context.Background()
	kim, err := w.s.Identity.AddPerson(ctx, "kim", "Kim", pdid.Nil)
	x.NoError(err)
	here := w.here(kim, "owner")
	person, err := w.s.Base.Party().Add(ctx, app.PartyAddRequest_builder{
		Tenant: app.TenantRef_builder{Id: w.tenant.GetId()}.Build(),
		Name:   "김민수", Kind: "person", Email: "kim@acme.example",
		Holder: app.HolderRef_builder{Id: here.GetId()}.Build(),
	}.Build())
	x.NoError(err)

	row := func(h *app.Holder) *ent.Holder {
		v, err := w.s.Ent.Holder.Get(ctx, idUuid(h.GetId()))
		x.NoError(err)
		return v
	}
	erased := func(at time.Time) {
		// Restored first, so that the mark is from `at`.
		x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: kim.Id}))
		x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: kim.Id, Erased: at}))
	}
	past := time.Now().Add(-w.s.Lifecycle.Grace - time.Hour)

	// roster has kim: restored, whatever the mark says.
	erased(past)
	x.NoError(w.s.Lifecycle.Sweep(ctx))
	x.Nil(row(here).DateLeaving, "restored at roster, and heard by asking")

	// Gone at roster, and the grace not over.
	x.NoError(w.s.Identity.ForgetPerson(ctx, kim.Id))
	erased(time.Now().Add(-time.Hour))
	x.NoError(w.s.Lifecycle.Sweep(ctx))
	x.Nil(row(here).DateErased, "waits out the grace")
	x.NotNil(row(here).DateLeaving)

	// Gone, and the grace over -- but a roster that cannot be asked decides
	// nothing, and that is no failure of the pass: kim is asked next pass.
	erased(past)
	nowhere, err := identity.Open(ctx, identity.Config{Addr: "127.0.0.1:1", Insecure: true, Key: "rt_nobody"}, "", nil)
	x.NoError(err)
	t.Cleanup(func() { nowhere.Close() })
	unasked := w.s.Lifecycle
	unasked.People = nowhere
	x.NoError(unasked.Sweep(ctx), "roster away fails no pass")
	x.Nil(row(here).DateErased, "roster could not say kim is still gone")

	// Anything else fails it: here kim's leaving, on a database that is gone.
	// Opened as the server opens one, so that it is a database on PostgreSQL
	// as on SQLite: `ent.Open` knows neither's driver by payday's name.
	var gone config.DbConfig
	gone.Driver, gone.Dsn = pdtest.DB(t)
	db, dialect, err := gone.Open(ctx)
	x.NoError(err)
	closed := ent.NewClient(ent.Driver(entsql.OpenDB(dialect, db)))
	x.NoError(closed.Close())
	failing := w.s.Lifecycle
	failing.Sessions.Db = closed
	x.Error(failing.Sweep(ctx), "a departure that failed")
	x.Nil(row(here).DateErased)

	x.NoError(w.s.Lifecycle.Sweep(ctx))
	v := row(here)
	x.NotNil(v.DateErased)
	x.Empty(v.Alias)
	p, err := w.s.Base.Party().Get(ctx, app.PartyGetRequest_builder{Ref: app.PartyRef_builder{Id: person.GetId()}.Build()}.Build())
	x.NoError(err)
	x.NotEqual("김민수", p.GetName())
	x.Empty(p.GetEmail())

	// Nothing more to do the next time.
	x.NoError(w.s.Lifecycle.Sweep(ctx))
}

func idUuid(b []byte) uuid.UUID {
	v, _ := pdid.From(b)
	return v.Uuid()
}

// TestTheDeploymentReconcilesByItself: every `app.members.reconcile` -- a
// day, unless told otherwise -- the deployment asks roster about every member
// here, as `loft identity reconcile --yes` does: one roster erased while the
// stream was not heard begins to leave, from now; one leaving here that roster
// has again stops; and what it marked is in the log. A roster that has nobody
// at all marks nobody.
func TestTheDeploymentReconcilesByItself(t *testing.T) {
	w := newWorld(t)
	x := w.x
	ctx := context.Background()
	kim, err := w.s.Identity.AddPerson(ctx, "kim", "Kim", pdid.Nil)
	x.NoError(err)
	lee, err := w.s.Identity.AddPerson(ctx, "lee", "Lee", pdid.Nil)
	x.NoError(err)
	gone := w.here(kim, "member")
	back := w.here(lee, "member")
	leaving := func(h *app.Holder) *time.Time {
		v, err := w.s.Ent.Holder.Get(ctx, idUuid(h.GetId()))
		x.NoError(err)
		return v.DateLeaving
	}
	var said bytes.Buffer
	lctx := log.Into(ctx, slog.New(slog.NewTextHandler(&said, nil)))

	// kim erased at roster, and nobody here heard; lee marked as leaving,
	// and roster has lee all along.
	x.NoError(w.s.Identity.ForgetPerson(ctx, kim.Id))
	x.NoError(w.s.Lifecycle.Apply(ctx, identity.Standing{Holder: lee.Id, Erased: time.Now().Add(-time.Hour)}))

	before := time.Now().Add(-time.Second)
	x.NoError(w.s.Lifecycle.Reconciling(lctx))
	x.NotNil(leaving(gone))
	x.True(leaving(gone).After(before), "from now, to wait the whole grace")
	x.Nil(leaving(back))
	x.Contains(said.String(), "member="+kim.Id.String())
	x.Contains(said.String(), "member="+lee.Id.String())

	// Nothing more to do, and nothing said.
	said.Reset()
	x.NoError(w.s.Lifecycle.Reconciling(lctx))
	x.Empty(said.String())

	// roster with nobody in it is not everybody leaving.
	x.NoError(w.s.Identity.ForgetPerson(ctx, lee.Id))
	owner, err := w.s.Ent.Holder.Query().Where(holder.Alias("owner")).Only(ctx)
	x.NoError(err)
	x.NoError(w.s.Identity.ForgetPerson(ctx, pdid.Id(owner.Id)))
	x.NoError(w.s.Lifecycle.Reconciling(lctx))
	x.Nil(leaving(back))
	x.Contains(said.String(), "auth.roster.tenant")

	// It is one of the deployment's loops, unless it is turned off.
	off := newWorldWith(t, func(c *cmd.Config) { c.App.Members.Reconcile = z.Ptr(time.Duration(0)) })
	x.Len(off.s.Spin, len(w.s.Spin)-1)
	for _, v := range []*time.Duration{nil, z.Ptr(time.Duration(0)), z.Ptr(-time.Hour), z.Ptr(6 * time.Hour)} {
		c := cmd.MembersConfig{Reconcile: v}
		switch {
		case v == nil:
			x.Equal(24*time.Hour, c.ReconcileEvery())
		case *v <= 0:
			x.Zero(c.ReconcileEvery())
		default:
			x.Equal(*v, c.ReconcileEvery())
		}
	}
}
