package cmd_test

import (
	"context"
	"testing"

	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/z"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/opensearchtest"
)

// TestWhatACallWroteIsFoundByTheNextSearch: no loop runs here, so the asset
// -- and the person -- is in the index because the call that made it wrote
// it there before it answered -- which is what a page that saves and then searches, as
// receiving a purchase does, waits on (D31).
func TestWhatACallWroteIsFoundByTheNextSearch(t *testing.T) {
	w := newWorldWith(t, func(c *cmd.Config) { c.Search = opensearchtest.Config(t) })
	x := w.x
	opensearchtest.Made(t, w.s.Index)

	assets := app.NewAssetServiceClient(w.conn)
	_, err := assets.Add(w.owner, app.AssetAddRequest_builder{Name: "고성능GPU서버", Kind: "item", Tag: "SV-1"}.Build())
	x.NoError(err)

	v, err := assets.Search(w.owner, app.AssetSearchRequest_builder{Q: "서버를"}.Build())
	x.NoError(err)
	x.Len(v.GetItems(), 1)
	x.Equal("고성능GPU서버", v.GetItems()[0].GetName())

	// A person, the same way: in the index of parties before the call
	// answered, and found by the given name alone.
	people := app.NewPartyServiceClient(w.conn)
	_, err = people.Add(w.owner, app.PartyAddRequest_builder{Name: "김민수", Kind: "person"}.Build())
	x.NoError(err)
	p, err := people.Search(w.owner, app.PartySearchRequest_builder{Q: "민수"}.Build())
	x.NoError(err)
	x.Len(p.GetItems(), 1)
	x.Equal("김민수", p.GetItems()[0].GetName())
}

// TestNothingIsQueuedWithoutAnEngine: a deployment that searches its
// database has no index to keep current, and no queue growing for one.
func TestNothingIsQueuedWithoutAnEngine(t *testing.T) {
	w := newWorld(t)
	x := w.x
	assets := app.NewAssetServiceClient(w.conn)
	a, err := assets.Add(w.owner, app.AssetAddRequest_builder{Name: "고성능GPU서버", Kind: "item", Tag: "SV-1"}.Build())
	x.NoError(err)
	_, err = w.s.Base.Asset().Patch(context.Background(), app.AssetPatchRequest_builder{Ref: app.AssetRef_builder{Id: a.GetId()}.Build(), Name: z.Ptr("저성능GPU서버"), DateUpdatedForce: z.Ptr(true)}.Build())
	x.NoError(err)
	n, err := w.s.Ent.SearchStale.Query().Count(context.Background())
	x.NoError(err)
	x.Zero(n)
}

// TestTheIndexHearsOfWhatChanged: a person who has an asset forgotten as 개인정보
// 삭제 forgets them, the asset erased, and the workspace taken out of the
// deployment -- each of them in the index after the loop's passes, and
// nothing found by what is gone.
func TestTheIndexHearsOfWhatChanged(t *testing.T) {
	w := newWorldWith(t, func(c *cmd.Config) { c.Search = opensearchtest.Config(t) })
	x := w.x
	ctx := context.Background()
	opensearchtest.Made(t, w.s.Index)
	passed := func() {
		t.Helper()
		for {
			n, err := w.s.Index.Pass(ctx)
			x.NoError(err)
			if n == 0 {
				break
			}
		}
	}

	people := app.NewPartyServiceClient(w.conn)
	assets := app.NewAssetServiceClient(w.conn)
	kim, err := people.Add(w.owner, app.PartyAddRequest_builder{Name: "김민수", Kind: "person", Code: "E-1001"}.Build())
	x.NoError(err)
	a, err := assets.Add(w.owner, app.AssetAddRequest_builder{Name: "공용 키보드", Kind: "item", Tag: "KB-1"}.Build())
	x.NoError(err)
	_, err = app.NewCustodyServiceClient(w.conn).Add(w.owner, app.CustodyAddRequest_builder{
		Party: app.PartyRef_builder{Id: kim.GetId()}.Build(),
		Lines: []*app.CustodyLineSpec{app.CustodyLineSpec_builder{Asset: app.AssetRef_builder{Id: a.GetId()}.Build()}.Build()},
	}.Build())
	x.NoError(err)
	passed()
	found := func(q string) []string {
		t.Helper()
		out := []string{}
		v, err := assets.Search(w.owner, app.AssetSearchRequest_builder{Q: q}.Build())
		x.NoError(err)
		for _, a := range v.GetItems() {
			out = append(out, a.GetName())
		}
		p, err := people.Search(w.owner, app.PartySearchRequest_builder{Q: q}.Build())
		x.NoError(err)
		for _, v := range p.GetItems() {
			out = append(out, v.GetName())
		}
		return out
	}
	x.ElementsMatch([]string{"공용 키보드", "김민수"}, found("김민수"))

	// Forgotten: the name they had finds nothing, the person's own document
	// or the asset they have.
	_, err = w.s.Base.Party().Patch(ctx, app.PartyPatchRequest_builder{
		Ref: app.PartyRef_builder{Id: kim.GetId()}.Build(), Name: z.Ptr("익명 1a2b3c4d"), Code: z.Ptr(""), DateUpdatedForce: z.Ptr(true),
	}.Build())
	x.NoError(err)
	passed()
	x.Empty(found("김민수"))
	x.Empty(found("e-1001"), "nor the code it had")
	x.ElementsMatch([]string{"공용 키보드", "익명 1a2b3c4d"}, found("1a2b3c4d"))

	// Erased: no document.
	_, err = assets.Erase(w.owner, app.AssetRef_builder{Id: a.GetId()}.Build())
	x.NoError(err)
	passed()
	x.Equal([]string{"익명 1a2b3c4d"}, found("1a2b3c4d"))

	// The workspace, taken out of the deployment: none of its documents,
	// though its rows went past the recorders.
	tid, err := pdid.From(w.tenant.GetId())
	x.NoError(err)
	_, err = w.s.Offboard(w.c).Purge(ctx, tid, false)
	x.NoError(err)
	passed()
	st, err := w.s.Index.Status(ctx)
	x.NoError(err)
	for _, v := range st.Types {
		x.True(v.Counted)
		x.Zero(v.Docs, v.Type)
	}
}
