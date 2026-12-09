package search_test

import (
	"testing"

	"github.com/stretchr/testify/require"

	paydaysearch "github.com/lesomnus/payday/search"

	"github.com/lesomnus/loft/internal/search"
)

// TestTextIsFoldedAsTheDatabaseFoldsIt: NFKC, then lower case -- payday's
// `search.Fold`, which is what `lower(normalize(x, NFKC))` does to what is
// kept.
func TestTextIsFoldedAsTheDatabaseFoldsIt(t *testing.T) {
	x := require.New(t)
	x.Equal("abc 카메라", paydaysearch.Fold("ＡＢＣ 카메라"), "full-width Latin")
	x.Equal("カメラ", paydaysearch.Fold("ｶﾒﾗ"), "half-width katakana")
	x.Equal("100%", paydaysearch.Fold("１００%"))
	x.Equal("ch-001", paydaysearch.Fold("CH-001"))
	x.Equal("의자", paydaysearch.Fold("의자"), "Hangul as it is")
}

// TestASearchIsTwoLettersOfHangulHanOrKanaAndThreeOfAnythingElse: of the
// whole text, folded, its white space out, counted in letters and not bytes
// (the owner's, D93) -- on both sides of each number.
func TestASearchIsTwoLettersOfHangulHanOrKanaAndThreeOfAnythingElse(t *testing.T) {
	for _, v := range []struct {
		q    string
		long bool
		why  string
	}{
		{"김", false, "one letter of Hangul"},
		{"의자", true, "two of Hangul"},
		{"김 민", true, "two of Hangul, the white space not counted"},
		{"漢", false, "one of Han"},
		{"漢字", true, "two of Han"},
		{"カ", false, "one of katakana"},
		{"カメ", true, "two of katakana"},
		{"ｶﾒ", true, "two of half-width katakana, once folded"},
		{"ひら", true, "two of hiragana"},
		{"ab", false, "two Latin letters"},
		{"abc", true, "three Latin letters"},
		{"a1", false, "a letter and a digit"},
		{"ＡＢ", false, "two full-width letters, two once folded"},
		{"ＡＢＣ", true, "three full-width letters"},
		{"가a", true, "two letters, one of them Hangul"},
		{"a b", false, "two Latin letters apart"},
		{"a b c", true, "three Latin letters apart"},
		{"%%%", true, "three of anything"},
		{"  ", false, "white space alone"},
	} {
		require.Equal(t, v.long, search.Enough(v.q), "%q: %s", v.q, v.why)
	}
}

// TestALikePatternMatchesWhatWasTyped: `%`, `_` and the escape itself are
// letters a person typed.
func TestALikePatternMatchesWhatWasTyped(t *testing.T) {
	x := require.New(t)
	x.Equal(`100\%`, search.Like("100%"))
	x.Equal(`a\_b`, search.Like("a_b"))
	x.Equal(`c:\\tmp`, search.Like(`c:\tmp`))
}
