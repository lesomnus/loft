package domain

import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	"uuid"

	"github.com/protobuf-orm/ent/dialect/sql"
	"golang.org/x/sync/errgroup"

	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/payday/search"

	app "github.com/lesomnus/loft"
	lsearch "github.com/lesomnus/loft/internal/search"
	"github.com/lesomnus/loft/server/pd"
)

// The three searches with text, in a deployment that names a search engine
// (D31, D93). payday keeps the index -- each asset, type, model and party a
// document of its own text, as the schema declares what it is found by -- and
// the engine answers, for each word typed, which rows' own text has it. The
// database does everything relational: the names an asset borrows from its
// type, its model and who has it, a party's from its team, a model's from its
// type; the request's filters; the order; the page; and the total.

// query is what was typed, white space around it taken out, or a refusal when
// it is too short to be a search ([lsearch.Enough]) -- on the engine and on
// the database alike, before anything is asked. Nothing typed is no search:
// the filters alone.
func query(q string) (string, error) {
	q = strings.TrimSpace(q)
	if q != "" && !lsearch.Enough(q) {
		return "", invalid("q", lsearch.TooShort)
	}
	return q, nil
}

const (
	// mostCandidates is how many rows the engine is asked for, of one word,
	// one type and one mode. What is past it is not found, and the total is
	// of what was found: a word common to most of a large workspace finds
	// its best five thousand, and counts those (D93). Nothing says a
	// search was cut there -- totals need not be exact (the owner's,
	// 2026-12-09) -- and the request's filters do not narrow what the engine
	// is asked, which would be a second way to search for a case that is
	// not the one somebody looking for a thing is in.
	mostCandidates = 5000

	// mostWords is how many of the words typed are asked, the first of them
	// that differ (D93): each is a call to the engine for each type and mode.
	mostWords = 5

	// askWithin is how long the engine is waited for, every call of one
	// search together, and askAtOnce how many of those are in flight at once.
	askWithin = 3 * time.Second
	askAtOnce = 8
)

// A role is what the engine is asked of one type for a search: which of its
// fields, in which mode. A name is asked in the engine's own matching -- its
// words, a word begun, a letter wrong -- and a code, a tag or a serial
// literally (`Contains`), where a piece of one is not the thing (D93).
type role struct {
	name string
	typ  string
	asks []ask
}

type ask struct {
	fields []string
	mode   search.Mode
}

// The types, by what payday calls them (their tables' names).
const (
	tAsset = "asset"
	tType  = "assettype"
	tModel = "itemmodel"
	tParty = "party"
)

var (
	assetOwn = role{"asset", tAsset, []ask{
		{[]string{"name"}, search.Unspecified},
		{[]string{"tag", "serial"}, search.Contains},
	}}
	typeName = role{"type", tType, []ask{
		{[]string{"name"}, search.Unspecified},
	}}
	modelOwn = role{"model", tModel, []ask{
		{[]string{"name", "maker"}, search.Unspecified},
		{[]string{"code"}, search.Contains},
	}}
	// lender is a party whose name another row borrows: an asset's
	// custodian, the team a party is in. Asked literally: a name with a
	// letter wrong finds a person's own row, and not everything they hold.
	lender = role{"lender", tParty, []ask{
		{[]string{"name", "code"}, search.Contains},
	}}
	partyOwn = role{"party", tParty, []ask{
		{[]string{"name"}, search.Unspecified},
		{[]string{"code"}, search.Contains},
	}}
)

// candidate is a row the engine found for a word: the word's place among the
// words asked, and the row.
type candidate struct {
	w  int
	id pdid.Id
}

// words is what is asked of the engine: the words of `q`, folded, the first
// [mostWords] that differ.
func words(q string) []string {
	out := []string{}
	for _, w := range strings.Fields(search.Fold(q)) {
		if len(out) == mostWords {
			break
		}
		if !slices.Contains(out, w) {
			out = append(out, w)
		}
	}
	return out
}

// ask asks the engine, for each word and each of `roles`, which rows of the
// tenant have the word in the role's fields: a call for each word, role and
// mode, at most [askAtOnce] at once and within [askWithin] in all. What it
// answers is each role's candidates, a row found in two modes once. An error
// is the engine's, never "no candidates".
func (t *Tx) ask(ws []string, roles ...role) (map[string][]candidate, error) {
	type call struct {
		role   role
		w      int
		mode   search.Mode
		fields []int32
	}
	calls := []call{}
	for _, r := range roles {
		n, ok := pd.SearchNames.Of(r.typ)
		if !ok {
			return nil, fmt.Errorf("search: %s declares no search", r.typ)
		}
		for _, a := range r.asks {
			fields := make([]int32, 0, len(a.fields))
			for _, name := range a.fields {
				i := slices.IndexFunc(n.Fields, func(f search.Field) bool { return f.Name == name })
				if i < 0 {
					return nil, fmt.Errorf("search: %s is not found by %s", r.typ, name)
				}
				fields = append(fields, n.Fields[i].Number)
			}
			for i := range ws {
				calls = append(calls, call{r, i, a.mode, fields})
			}
		}
	}

	found := map[string][]candidate{}
	seen := map[string]map[candidate]bool{}
	var mu sync.Mutex
	ctx, cancel := context.WithTimeout(t.ctx, askWithin)
	defer cancel()
	g, ctx := errgroup.WithContext(ctx)
	g.SetLimit(askAtOnce)
	for _, c := range calls {
		g.Go(func() error {
			hits, _, err := t.deps.Finder.Find(ctx, search.Query{
				Text:  ws[c.w],
				Mode:  c.mode,
				Limit: mostCandidates,
				Kinds: []search.Kind{{
					Type:     c.role.typ,
					Tenants:  search.Only(t.tenant),
					Readable: search.Every(),
					Fields:   c.fields,
				}},
			})
			if err != nil {
				return err
			}
			mu.Lock()
			defer mu.Unlock()
			if seen[c.role.name] == nil {
				seen[c.role.name] = map[candidate]bool{}
			}
			for _, h := range hits {
				v := candidate{c.w, h.ID}
				if h.Type != c.role.typ || seen[c.role.name][v] {
					continue
				}
				seen[c.role.name][v] = true
				found[c.role.name] = append(found[c.role.name], v)
			}
			return nil
		})
	}
	if err := g.Wait(); err != nil {
		return nil, err
	}
	return found, nil
}

// via is a column of the table searched whose value is a row of a role: the
// row itself (own), or what it borrows a name from.
type via struct {
	col  string
	role role
	own  bool
}

// candidates writes the candidates of one role as a relation `(w, id)`, one
// value of the statement however many there are: on PostgreSQL two arrays
// unnested side by side, on SQLite one JSON array of pairs.
func (t *Tx) candidates(b *sql.Builder, cs []candidate) {
	if t.postgres() {
		ws := make([]string, len(cs))
		ids := make([]string, len(cs))
		for i, c := range cs {
			ws[i] = strconv.Itoa(c.w)
			ids[i] = c.id.Uuid().String()
		}
		b.S("SELECT c.w, c.id FROM unnest(CAST(")
		b.Arg("{" + strings.Join(ws, ",") + "}")
		b.S(" AS int[]), CAST(")
		b.Arg("{" + strings.Join(ids, ",") + "}")
		b.S(" AS uuid[])) AS c(w, id)")
		return
	}
	pairs := make([][2]any, len(cs))
	for i, c := range cs {
		pairs[i] = [2]any{c.w, c.id.Uuid().String()}
	}
	j, _ := json.Marshal(pairs)
	// Typed, so that the identifier has the column's affinity: SQLite then
	// looks a candidate up by an index it makes of the relation, where an
	// untyped json_extract is compared with every row of the table instead
	// -- a borrowed name found in five thousand parties, against every asset.
	b.S("SELECT CAST(json_extract(value, '$[0]') AS INTEGER) AS w, CAST(json_extract(value, '$[1]') AS TEXT) AS id FROM json_each(")
	b.Arg(string(j))
	b.S(")")
}

// ids writes a list of identifiers as a relation `(id)`, as [Tx.candidates]
// does.
func (t *Tx) ids(b *sql.Builder, ids []uuid.UUID) {
	vs := make([]string, len(ids))
	for i, v := range ids {
		vs[i] = v.String()
	}
	if t.postgres() {
		b.S("SELECT unnest(CAST(")
		b.Arg("{" + strings.Join(vs, ",") + "}")
		b.S(" AS uuid[])) AS id")
		return
	}
	j, _ := json.Marshal(vs)
	b.S("SELECT value AS id FROM json_each(")
	b.Arg(string(j))
	b.S(")")
}

// ranked is a page of the rows a search answers, best first, and how many it
// answers in all: the rows of `table` (aliased r) that `where` lets through
// and that a word found -- by a role in `vs`, the row itself or a row it
// borrows a name from.
//
// Each role's candidates are a relation `(w, id)`, and `hit (id, w, own)` is
// one join of them a role, on the column that names that role's row: so the
// statement grows with the roles and not with the words, and costs what was
// found -- one look-up a candidate of the row itself, one pass over the
// tenant's rows for each role it borrows from that found any. A row's rank is
// `hit` grouped by row, and a word's rarity `hit` grouped by word. Best first:
//
//  1. a row whose own `exact` columns, folded, are the whole of what was
//     typed;
//  2. more of the words matched;
//  3. the rarer word matched: a word's rarity is how few rows of this
//     result it matched -- never a statistic of the index -- and a row goes
//     by the rarest it matched;
//  4. more words matched by the row's own text, before those matched only
//     through what it borrows a name from;
//  5. by `by`, then by key.
func (t *Tx) ranked(table string, where func(b *sql.Builder), typed string, found map[string][]candidate, vs []via, exact []string, by string, offset, size int) ([]uuid.UUID, int, error) {
	asked := []via{}
	for _, v := range vs {
		if len(found[v.role.name]) > 0 {
			asked = append(asked, v)
		}
	}
	if len(asked) == 0 {
		return nil, 0, nil
	}

	b := t.q()
	b.S("WITH ")
	for i, v := range asked {
		// Made once: SQLite would otherwise read the JSON again for every
		// row it joins (PostgreSQL makes a function's rows once either way).
		b.S("c" + strconv.Itoa(i) + " (w, id) AS ")
		if !t.postgres() {
			b.S("MATERIALIZED ")
		}
		b.S("(")
		t.candidates(b, found[v.role.name])
		b.S("), ")
	}
	// Made once too: it is read twice, by row and by word.
	b.S("hit (id, w, own) AS ")
	if !t.postgres() {
		b.S("MATERIALIZED ")
	}
	b.S("(")
	for i, v := range asked {
		if i > 0 {
			b.S(" UNION ALL ")
		}
		own := "0"
		if v.own {
			own = "1"
		}
		c := "c" + strconv.Itoa(i)
		b.S(`SELECT r."id", ` + c + ".w, " + own + " FROM " + table + " r JOIN " + c + " ON r." + v.col + " = " + c + ".id WHERE ")
		where(b)
	}
	b.S("), word (w, n) AS (SELECT w, COUNT(DISTINCT id) FROM hit GROUP BY w)")
	b.S(", found (id, words, own, rare) AS (SELECT hit.id, COUNT(DISTINCT hit.w), COUNT(DISTINCT CASE WHEN hit.own = 1 THEN hit.w END), MIN(word.n)" +
		" FROM hit JOIN word ON word.w = hit.w GROUP BY hit.id)")
	b.S(` SELECT r."id" AS id, COUNT(*) OVER () AS total FROM found JOIN ` + table + ` r ON r."id" = found.id ORDER BY CASE WHEN `)
	for i, col := range exact {
		if i > 0 {
			b.S(" OR ")
		}
		b.S(fold(t.postgres(), `r."`+col+`"`) + " = ")
		b.Arg(typed)
	}
	b.S(` THEN 1 ELSE 0 END DESC, found.words DESC, found.rare ASC, found.own DESC, r."` + by + `" ASC, r."id" ASC LIMIT `)
	b.Arg(size)
	b.S(" OFFSET ")
	b.Arg(offset)

	var rows []struct {
		Id    string `sql:"id"`
		Total int    `sql:"total"`
	}
	if err := t.rows(b, &rows); err != nil {
		return nil, 0, err
	}
	if len(rows) == 0 && offset > 0 {
		// A page past the end counts what there is all the same.
		_, total, err := t.ranked(table, where, typed, found, vs, exact, by, 0, 1)
		return nil, total, err
	}
	keys := make([]uuid.UUID, 0, len(rows))
	total := 0
	for _, r := range rows {
		k, err := uuid.Parse(r.Id)
		if err != nil {
			return nil, 0, err
		}
		keys = append(keys, k)
		total = r.Total
	}
	return keys, total, nil
}

// typedAs is what was typed as a row's own text is compared with it whole:
// folded, its words one space apart.
func typedAs(q string) string { return strings.Join(strings.Fields(search.Fold(q)), " ") }

// searchEngine is a search of assets the engine answers: an asset is found by
// its own name, tag or serial, or by the name of its type, its model (and the
// model's maker and code) or who has it; read as [Tx.found] reads it.
func (t *Tx) searchEngine(req *app.AssetSearchRequest, q string) (*app.AssetSearchResponse, error) {
	size, offset := int(req.GetSize()), int(req.GetOffset())
	if size <= 0 || size > 500 {
		size = 50
	}
	var within []uuid.UUID
	if req.HasWithin() {
		_, root, err := t.get(req.GetWithin(), "within")
		if err != nil {
			return nil, err
		}
		if within, err = t.descendants(root.Uuid()); err != nil {
			return nil, err
		}
	}

	ws := words(q)
	found, err := t.ask(ws, assetOwn, typeName, modelOwn, lender)
	if err != nil {
		return nil, t.unanswered(err)
	}
	where := func(b *sql.Builder) {
		b.S(`r."tenant_id" = `)
		b.Arg(t.tenant.Uuid())
		b.S(` AND r."date_erased" IS NULL`)
		if v := req.GetKind(); v != "" {
			b.S(` AND r."kind" = `)
			b.Arg(v)
		}
		if v := req.GetStatus(); v != "" {
			b.S(` AND r."status" = `)
			b.Arg(v)
		}
		if req.HasType() {
			b.S(` AND r."type_id" = `)
			b.Arg(uuidOf(req.GetType().GetId()))
		}
		if req.HasCustodian() {
			b.S(` AND r."custodian_id" = `)
			b.Arg(uuidOf(req.GetCustodian().GetId()))
		}
		if within != nil {
			b.S(` AND r."id" IN (`)
			t.ids(b, within)
			b.S(")")
		}
	}
	keys, total, err := t.ranked("asset", where, typedAs(q), found, []via{
		{`"id"`, assetOwn, true},
		{`"type_id"`, typeName, false},
		{`"model_id"`, modelOwn, false},
		{`"custodian_id"`, lender, false},
	}, []string{"name", "tag", "serial"}, "tag", offset, size)
	if err != nil {
		return nil, err
	}
	return t.found(keys, total), nil
}

// searchPartiesEngine is [domainParty.Search]'s engine branch: a party is
// found by its own name or code, or by the name or code of the team or
// organization it is in.
func (t *Tx) searchPartiesEngine(q, kind string, offset, size int) ([]uuid.UUID, int, error) {
	found, err := t.ask(words(q), partyOwn, lender)
	if err != nil {
		return nil, 0, t.unanswered(err)
	}
	where := func(b *sql.Builder) {
		b.S(`r."tenant_id" = `)
		b.Arg(t.tenant.Uuid())
		b.S(` AND r."date_erased" IS NULL`)
		if kind != "" {
			b.S(` AND r."kind" = `)
			b.Arg(kind)
		}
	}
	return t.ranked("party", where, typedAs(q), found, []via{
		{`"id"`, partyOwn, true},
		{`"parent_id"`, lender, false},
	}, []string{"name", "code"}, "name", offset, size)
}

// searchModelsEngine is [domainItemModel.Search]'s engine branch: a model is
// found by its own name, maker or code, or by its type's name.
func (t *Tx) searchModelsEngine(q string, of uuid.UUID, offset, size int) ([]uuid.UUID, int, error) {
	found, err := t.ask(words(q), modelOwn, typeName)
	if err != nil {
		return nil, 0, t.unanswered(err)
	}
	where := func(b *sql.Builder) {
		b.S(`r."tenant_id" = `)
		b.Arg(t.tenant.Uuid())
		b.S(` AND r."date_erased" IS NULL`)
		if of != uuid.Nil() {
			b.S(` AND r."type_id" = `)
			b.Arg(of)
		}
	}
	return t.ranked("itemmodel", where, typedAs(q), found, []via{
		{`"id"`, modelOwn, true},
		{`"type_id"`, typeName, false},
	}, []string{"name", "code"}, "name", offset, size)
}
