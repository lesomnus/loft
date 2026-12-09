package domain_test

import (
	"testing"

	app "github.com/lesomnus/loft"
)

// shortest holds the three searches to the minimum on both sides of each
// number (the owner's, D93): two letters when any is Hangul, Han or kana,
// three otherwise, of the whole text folded and with its white space out.
// Nothing typed is no search, and the filters alone.
func (e *env) shortest() {
	e.t.Helper()
	x := e.x
	searches := map[string]func(q string) error{
		"assets": func(q string) error {
			_, err := e.app().Asset().Search(e.owner, app.AssetSearchRequest_builder{Q: q}.Build())
			return err
		},
		"people": func(q string) error {
			_, err := e.app().Party().Search(e.owner, app.PartySearchRequest_builder{Q: q}.Build())
			return err
		},
		"models": func(q string) error {
			_, err := e.app().ItemModel().Search(e.owner, app.ItemModelSearchRequest_builder{Q: q}.Build())
			return err
		},
	}
	for name, search := range searches {
		for _, q := range []string{"김", "ab", "a1", "ＡＢ", " a b ", "%"} {
			e.tooShort(search(q), name+" "+q)
		}
		for _, q := range []string{"김 민", "abc", "가a", "의자", "ＡＢＣ"} {
			x.NoError(search(q), "%s %q is a search", name, q)
		}
	}

	all, err := e.app().Asset().Search(e.owner, app.AssetSearchRequest_builder{Kind: "item"}.Build())
	x.NoError(err)
	x.NotEmpty(all.GetItems(), "nothing typed is the filters alone")
	blank, err := e.app().Asset().Search(e.owner, app.AssetSearchRequest_builder{Q: "  ", Kind: "item"}.Build())
	x.NoError(err)
	x.Equal(all.GetTotal(), blank.GetTotal(), "white space alone is nothing typed")
	people, err := e.app().Party().Search(e.owner, app.PartySearchRequest_builder{Kind: "person"}.Build())
	x.NoError(err)
	x.NotEmpty(people.GetItems())
	models, err := e.app().ItemModel().Search(e.owner, app.ItemModelSearchRequest_builder{}.Build())
	x.NoError(err)
	x.NotEmpty(models.GetItems())
}

// TestASearchTooShortIsRefusedByTheDatabase, in a deployment that names no
// engine.
func TestASearchTooShortIsRefusedByTheDatabase(t *testing.T) {
	e := newEnv(t)
	e.shelf()
	e.roster()
	e.shortest()
}

// TestASearchTooShortIsRefusedBeforeTheEngineIsAsked, in one that names
// one: the same rule, before anything is asked.
func TestASearchTooShortIsRefusedBeforeTheEngineIsAsked(t *testing.T) {
	e := newSearchingEnv(t)
	e.shelf()
	e.roster()
	e.indexed()
	e.shortest()
}
