// Package search is how Loft compares what a person types with what is kept,
// beside payday's `search`: how long a text has to be to be searched, and how
// the database matches it in a deployment that names no search engine -- a
// checkout, or one small enough not to need one (D31). Every row of the
// tenant is read there. A deployment that wants an index names an engine
// (`search:`, payday's), and the database's search is not made any faster.
//
// # Folded
//
// NFKC, then lower case -- `lower(normalize(x, NFKC))` on PostgreSQL,
// payday's `search.Fold` here -- so that a full-width `ＡＢＣ` and a
// half-width `ｶﾒﾗ` are found by `abc` and `カメラ`. Hiragana and katakana are
// not one another, and neither are simplified and traditional Chinese: that
// takes a dictionary, not a normal form. The engine is handed text folded the
// same way.
//
// # Long enough
//
// A search is at least two letters of Hangul, Han or kana, or three of
// anything else ([Enough]): shorter, it is no search anybody meant, and a
// load on whatever answers it. The page says the same before it sends
// anything (`ts/src/api.ts`, `searchable`).
package search

import (
	"strings"
	"unicode"

	"github.com/lesomnus/payday/search"
)

// The fewest letters a search is of, once folded and with its white space out
// (the owner's, 2026-12-09, D93): two when any is Hangul, Han, hiragana or
// katakana -- a word of two such letters is a name, `의자`, `김민` -- and
// three otherwise, where two Latin letters or digits are a piece of every
// code.
const (
	MinLetters     = 3
	MinWideLetters = 2
)

// Enough says whether `q` is long enough to be searched: folded, its white
// space taken out, at least [MinWideLetters] letters when any of them is
// Hangul, Han, hiragana or katakana, and [MinLetters] otherwise. Of the whole
// text, not of each word: `김 민` is two letters, and a search. Letters are
// runes, not bytes.
//
// The page's `searchable` (`ts/src/api.ts`) is the same rule; change both.
func Enough(q string) bool {
	n, wide := 0, false
	for _, r := range search.Fold(q) {
		if unicode.IsSpace(r) {
			continue
		}
		n++
		wide = wide || unicode.In(r, unicode.Hangul, unicode.Han, unicode.Hiragana, unicode.Katakana)
	}
	if wide {
		return n >= MinWideLetters
	}
	return n >= MinLetters
}

// TooShort is what a search too short to be searched is refused with, said
// to the person who typed it.
const TooShort = "검색어가 짧습니다. 한글·한자·가나는 두 글자부터, 그 밖의 글자는 세 글자부터 찾습니다"

// Like is a folded query as a LIKE pattern matches it literally, under
// `ESCAPE '\'`: a person who types `100%` means the percent sign.
func Like(q string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(q)
}
