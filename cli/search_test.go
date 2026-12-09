package cli_test

import (
	"context"
	"testing"
	"time"

	"github.com/lesomnus/payday/frame"
	"github.com/lesomnus/payday/pdid"
	"github.com/stretchr/testify/require"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/ent"
	"github.com/lesomnus/loft/internal/ent/event"
	"github.com/lesomnus/loft/internal/ent/holder"
	"github.com/lesomnus/loft/internal/ent/placement"
	enttenant "github.com/lesomnus/loft/internal/ent/tenant"
	"github.com/lesomnus/loft/internal/opensearchtest"
	"github.com/lesomnus/loft/server/operator"
)

// TestASearchCommandSaysWhenNoEngineIsNamed: a deployment that names none
// searches its database, and has no index to tell anybody about.
func TestASearchCommandSaysWhenNoEngineIsNamed(t *testing.T) {
	d := deploy(t)
	for _, v := range [][]string{{"status"}, {"reindex"}, {"remove", "--yes"}, {"analyze", "웹서버"}} {
		_, err := d.loft(t, append([]string{"search"}, v...)...)
		require.ErrorContains(t, err, "search.engine names no engine", "%v", v)
		require.ErrorContains(t, err, "LOFT_SEARCH_ENGINE", "%v", v)
	}
}

// TestAReindexMakesTheIndexAndSwapsItIn: no index until a reindex makes one;
// then every type in it with the documents the database holds, the status
// healthy, and a Korean name split into its words. A row written past the
// servers is missing from it, and the status says so; a second reindex makes
// the index again from the rows as they are -- the index that answers then
// holds that row too, and nothing is left beside it. A removal says what it
// would delete before it does.
//
// Which index answers is the adapter's, and payday says only its shape and
// whether another is beside it: that the second reindex made a new index
// rather than wrote into the first is seen by the row only the rows had.
func TestAReindexMakesTheIndexAndSwapsItIn(t *testing.T) {
	x := require.New(t)
	ctx := context.Background()
	d := deployWith(t, func(c *cmd.Config) { c.Search = opensearchtest.Config(t) })
	x.NotNil(d.s.Index)
	acme, err := d.s.Ent.Tenant.Query().Where(enttenant.Alias("acme")).Only(ctx)
	x.NoError(err)
	as := ownerOf(t, d, acme.Id)
	_, err = d.s.Ungated.Asset().Add(as, app.AssetAddRequest_builder{Name: "고성능GPU서버", Tag: "SV-1"}.Build())
	x.NoError(err)
	// whole holds the index to what the database holds: one of this build's
	// shape answering, nothing beside it, and a document for each row.
	whole := func() {
		st, err := d.s.Index.Status(ctx)
		x.NoError(err)
		x.True(st.Index.Exists)
		x.Equal(st.Shape, st.Index.Shape)
		x.False(st.Reindexing(), "nothing is left beside the index that answers")
		x.Len(st.Types, 4, "asset, assettype, itemmodel, party")
		for _, v := range st.Types {
			x.True(v.Counted)
			x.Equal(v.Rows, v.Docs, "%s: a document for each row", v.Type)
		}
	}

	out, err := d.loft(t, "search", "status")
	x.NoError(err)
	x.Contains(out, "not healthy")
	x.Contains(out, "no index answers")

	out, err = d.loft(t, "search", "reindex")
	x.NoError(err, out)
	x.Contains(out, "made the index again, of shape "+d.s.Index.Shape+", and it answers now")
	for _, typ := range []string{"asset", "assettype", "itemmodel", "party"} {
		x.Regexp(`(?m)^  `+typ+` +\d+ documents$`, out, "every type, made")
	}
	whole()
	out, err = d.loft(t, "search", "status")
	x.NoError(err)
	x.Contains(out, "healthy: an index of this build's shape answers, and it is current")
	x.NotContains(out, "not healthy")

	out, err = d.loft(t, "search", "analyze", "GPU서버")
	x.NoError(err)
	x.Contains(out, "gpu · 서버")

	// A row whose line on the queue is gone, as one written past the servers
	// has none: no document, and nothing to make one.
	_, err = d.s.Ungated.Asset().Add(as, app.AssetAddRequest_builder{Name: "서버 랙", Tag: "RK-1"}.Build())
	x.NoError(err)
	_, err = d.s.Ent.SearchStale.Delete().Exec(ctx)
	x.NoError(err)
	out, err = d.loft(t, "search", "status")
	x.NoError(err)
	x.Contains(out, "asset has 1 rows with no document and nothing in the queue")

	out, err = d.loft(t, "search", "reindex")
	x.NoError(err, out)
	whole()

	out, err = d.loft(t, "search", "remove")
	x.NoError(err)
	x.Contains(out, "would delete every index this deployment made (documents: ")
	still, err := d.s.Index.Status(ctx)
	x.NoError(err)
	x.True(still.Index.Exists, "a removal asked about deleted something")
	out, err = d.loft(t, "search", "remove", "--yes")
	x.NoError(err)
	x.Contains(out, "deleted every index this deployment made")
	out, err = d.loft(t, "search", "status")
	x.NoError(err)
	x.Contains(out, "no index answers")
	out, err = d.loft(t, "search", "remove", "--yes")
	x.NoError(err)
	x.Contains(out, "this deployment has no index to delete")
}

// ownerOf is a context framed as acme's owner, for what a test writes
// through the domain layer as a member would.
func ownerOf(t *testing.T, d *deployment, tenant [16]byte) context.Context {
	t.Helper()
	ctx := context.Background()
	// The first of the workspace's members: whom it was put up for.
	h, err := d.s.Ent.Holder.Query().Where(holder.TenantId(tenant)).Order(ent.Asc(holder.FieldDateCreated), ent.Asc(holder.FieldId)).First(ctx)
	require.NoError(t, err)
	row, err := d.s.Base.Holder().Get(ctx, app.HolderGetRequest_builder{Ref: app.HolderRef_builder{Id: h.Id[:]}.Build()}.Build())
	require.NoError(t, err)
	f := frame.New(pdid.Id(h.Id), pdid.Id(tenant), frame.Whole()).WithScope(frame.Only(pdid.Id(tenant))).WithRow(row)
	return frame.Into(ctx, f)
}

// TestTheWindowsTakeWhatTheyNoLongerReachAtTheOperatorsWord: a plan says
// what a pass would take of a workspace that keeps 180 days of its history,
// and takes none of it; a run is refused while the deployment destroys
// nothing by its windows, and where it does, takes what the plan said, its
// receipt the operator's.
func TestTheWindowsTakeWhatTheyNoLongerReachAtTheOperatorsWord(t *testing.T) {
	x := require.New(t)
	ctx := context.Background()
	day := 24 * time.Hour

	// A year of a laptop's history, the first of it past a 180-day window.
	history := func(d *deployment) *app.Asset {
		acme, err := d.s.Ent.Tenant.Query().Where(enttenant.Alias("acme")).Only(ctx)
		x.NoError(err)
		as := ownerOf(t, d, acme.Id)
		now := time.Now()
		t.Cleanup(func() { d.s.Deps.Now = nil })
		at := func(v time.Duration) { d.s.Deps.Now = func() time.Time { return now.Add(v) } }
		at(-400 * day)
		a, err := d.s.Ungated.Asset().Add(as, app.AssetAddRequest_builder{Name: "A", Kind: "space"}.Build())
		x.NoError(err)
		b, err := d.s.Ungated.Asset().Add(as, app.AssetAddRequest_builder{Name: "B", Kind: "space"}.Build())
		x.NoError(err)
		laptop, err := d.s.Ungated.Asset().Add(as, app.AssetAddRequest_builder{
			Name: "노트북", Tag: "NB-1", Kind: "item", To: app.AssetRef_builder{Id: a.GetId()}.Build(),
		}.Build())
		x.NoError(err)
		at(-300 * day)
		_, err = d.s.Ungated.Asset().Move(as, app.AssetMoveRequest_builder{
			Ref: app.AssetRef_builder{Id: laptop.GetId()}.Build(), To: app.AssetRef_builder{Id: b.GetId()}.Build(),
		}.Build())
		x.NoError(err)
		at(-100 * day)
		_, err = d.s.Ungated.Asset().Move(as, app.AssetMoveRequest_builder{
			Ref: app.AssetRef_builder{Id: laptop.GetId()}.Build(), To: app.AssetRef_builder{Id: a.GetId()}.Build(),
		}.Build())
		x.NoError(err)
		d.s.Deps.Now = nil
		_, err = d.s.Ent.Tenant.UpdateOneId(acme.Id).SetKeepDays(180).Save(ctx)
		x.NoError(err)
		return laptop
	}
	placements := func(d *deployment) int {
		n, err := d.s.Ent.Placement.Query().Count(ctx)
		x.NoError(err)
		return n
	}

	// Off: planned, and refused to run.
	d := deploy(t)
	out, err := d.loft(t, "retention", "plan")
	x.NoError(err, out)
	x.Contains(out, "acme: kept forever")
	x.Contains(out, "app.retention.apply is off")
	history(d)
	before := placements(d)
	out, err = d.loft(t, "retention", "plan", "--tenant", "acme")
	x.NoError(err, out)
	x.Contains(out, "acme: what was over before ")
	x.Contains(out, "history would take ")
	x.NotContains(out, "would take 0:", "a plan of a year's history took nothing")
	x.Equal(before, placements(d), "a plan took something")
	_, err = d.loft(t, "retention", "run", "--tenant", "acme")
	x.ErrorContains(err, "app.retention.apply is off")
	x.Equal(before, placements(d))

	// On: taken, the receipt the operator's.
	d = deployWith(t, func(c *cmd.Config) { c.App.Retention.Apply = true })
	laptop := history(d)
	before = placements(d)
	out, err = d.loft(t, "retention", "run", "--tenant", "@acme")
	x.NoError(err, out)
	x.Contains(out, "acme: what was over before ")
	x.Contains(out, "history took ")
	x.Less(placements(d), before)
	n, err := d.s.Ent.Placement.Query().Where(placement.ChildId([16]byte(laptop.GetId()))).Count(ctx)
	x.NoError(err)
	x.Positive(n, "what the window still reaches went")
	r, err := d.s.Ent.Event.Query().Where(event.Kind("retention.expired")).Only(ctx)
	x.NoError(err)
	x.NotNil(r.ActorId)
	x.Equal(operator.Id("alice").Uuid(), *r.ActorId, "the receipt is the operator's")
}
