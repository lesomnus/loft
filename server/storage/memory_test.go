package storage_test

import (
	"io"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/server/storage"
)

func TestMemoryKeepsAFileUntilItIsDeleted(t *testing.T) {
	x, ctx := require.New(t), t.Context()
	var m storage.Memory

	n, err := m.Put(ctx, "a", strings.NewReader("hello"))
	x.NoError(err)
	x.EqualValues(5, n)
	f, err := m.Open(ctx, "a")
	x.NoError(err)
	b, err := io.ReadAll(f)
	x.NoError(err)
	x.NoError(f.Close())
	x.Equal("hello", string(b))

	x.NoError(m.Delete(ctx, "a"))
	_, err = m.Open(ctx, "a")
	x.ErrorIs(err, storage.ErrNoFile)
}
