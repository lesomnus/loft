package domain_test

import (
	"testing"

	"github.com/lesomnus/z"

	app "github.com/lesomnus/loft"
)

// TestARenameIsFoundThroughTheJoin: a type and a team renamed, and the
// assets, models and people that borrow the name are found by the new one at
// the next search and not by the old -- nor by a piece of it, `팀`, which the
// new name has too. Only the renamed rows' own documents are made again: the
// name is joined when a search asks (D93), and no asset's document holds it.
func TestARenameIsFoundThroughTheJoin(t *testing.T) {
	e := newSearchingEnv(t)
	x := e.x
	ty, err := e.app().AssetType().Add(e.owner, app.AssetTypeAddRequest_builder{Name: "프로젝터", Kind: "item"}.Build())
	x.NoError(err)
	_, err = e.app().ItemModel().Add(e.owner, app.ItemModelAddRequest_builder{Name: "ThinkPad X1", Maker: "Lenovo", Type: ref[app.AssetTypeRef](ty.GetId())}.Build())
	x.NoError(err)
	team, err := e.app().Party().Add(e.owner, app.PartyAddRequest_builder{Name: "개발팀", Kind: "team"}.Build())
	x.NoError(err)
	_, err = e.app().Party().Add(e.owner, app.PartyAddRequest_builder{Name: "김민수", Kind: "person", ParentId: team.GetId()}.Build())
	x.NoError(err)
	beam := app.AssetAddRequest_builder{Name: "회의실 빔", Kind: "item", Type: ref[app.AssetTypeRef](ty.GetId()), DateOccurred: e.ago(day)}.Build()
	_, err = e.app().Asset().Add(e.owner, beam)
	x.NoError(err)
	e.indexed()
	x.Equal([]string{"회의실 빔"}, e.searched("프로젝터"))

	_, err = e.app().AssetType().Patch(e.owner, app.AssetTypePatchRequest_builder{Ref: ref[app.AssetTypeRef](ty.GetId()), Name: z.Ptr("영상 장비"), DateUpdatedForce: z.Ptr(true)}.Build())
	x.NoError(err)
	_, err = e.app().Party().Patch(e.owner, app.PartyPatchRequest_builder{Ref: ref[app.PartyRef](team.GetId()), Name: z.Ptr("플랫폼팀"), DateUpdatedForce: z.Ptr(true)}.Build())
	x.NoError(err)
	e.indexed()

	x.Equal([]string{"회의실 빔"}, e.searched("영상"), "an asset, by its type's new name")
	x.Empty(e.searched("프로젝터"), "and not by the old one")
	x.Equal([]string{"ThinkPad X1"}, e.models("영상", nil), "a model, by its type's new name")
	x.ElementsMatch([]string{"플랫폼팀", "김민수"}, e.people("플랫폼팀", ""), "a person, by the team's new name")
	x.Empty(e.people("개발팀", ""))
}
