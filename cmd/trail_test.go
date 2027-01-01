package cmd_test

import (
	"bytes"
	"context"
	"encoding/base64"
	"testing"

	"github.com/lesomnus/payday/audit"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/payday/trail"
	"github.com/stretchr/testify/require"

	"github.com/lesomnus/loft/cmd"
	"github.com/lesomnus/loft/internal/ent"
	entaudit "github.com/lesomnus/loft/internal/ent/audit"
	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/server/pd"
	"github.com/lesomnus/loft/server/tenancy"
)

// What Loft writes past its servers is on the trail as the act it is
// (payday#108), so a check of the rows finds nothing after it, and finds a row
// changed past it.

var digestKey = bytes.Repeat([]byte{7}, 32)

// digestWorld is a world whose trail keeps a digest of every row, set up as
// `with` says, and the digest it is checked by.
func digestWorld(t *testing.T, with func(*cmd.Config)) (*world, *audit.Digest) {
	t.Helper()

	w := newWorldWith(t, func(c *cmd.Config) {
		if with != nil {
			with(c)
		}
		c.Audit.Digest.Key = "base64:" + base64.StdEncoding.EncodeToString(digestKey)
	})
	d, err := audit.NewDigest(digestKey)
	require.NoError(t, err)

	return w, d
}

// check is the world's rows against its trail.
func (w *world) check(t *testing.T, d *audit.Digest) audit.Rows {
	t.Helper()

	got, err := pd.Digests(context.Background(), w.s.Ent, d, trail.Policy{})
	require.NoError(t, err)

	return got
}

// acts is what the trail says was done to the row `id` names, oldest first.
func (w *world) acts(t *testing.T, id pdid.Id) []*ent.Audit {
	t.Helper()

	vs, err := w.s.Ent.Audit.Query().
		Where(entaudit.ObjectId(id.Uuid())).
		Order(ent.Asc(entaudit.FieldDateCreated), ent.Asc(entaudit.FieldId)).
		All(context.Background())
	require.NoError(t, err)

	return vs
}

// TestTheAddressFollowedIsOnTheTrail (D86): the workspace taking the tenant's
// address at roster is a write through the servers, which the trail says.
func TestTheAddressFollowedIsOnTheTrail(t *testing.T) {
	w, d := digestWorld(t, nil)
	x := w.x
	ctx := context.Background()

	tid := tenantId(x, w.tenant)
	before := len(w.acts(t, tid))
	was, err := tenancy.Follow(ctx, w.s.Base, identity.Tenant{Id: tid, Alias: "lab-2"})
	x.NoError(err)
	x.Equal(w.tenant.GetAlias(), was)
	x.Len(w.acts(t, tid), before+1)

	got := w.check(t, d)
	x.True(got.Ok(), "%+v", got)
}
