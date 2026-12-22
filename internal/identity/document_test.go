package identity

import (
	"log/slog"
	"slices"
	"strconv"
	"testing"

	"github.com/lesomnus/z"
	"github.com/stretchr/testify/require"

	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdtest"
	rosterembedded "github.com/lesomnus/roster/embedded"
	"github.com/lesomnus/roster/rstr"
)

// documentFile is the document an operator installs Loft from.
const documentFile = "../../deploy/roster/app.yaml"

// TestTheDocumentAnOperatorInstallsFromIsLofts: the file handed to a roster
// beside Loft, read as roster reads it, says release by release what the
// roster in this process is given.
func TestTheDocumentAnOperatorInstallsFromIsLofts(t *testing.T) {
	x := require.New(t)
	d, err := rosterembedded.ReadDocument(documentFile)
	x.NoError(err)
	for i := range d.Releases {
		// One the file does not name is read as none, and not as nil.
		x.Empty(d.Releases[i].Roles, "Loft writes the roles it ships itself, from its own ledger (D90)")
		d.Releases[i].Roles = nil
	}
	x.Equal(document, *d, "%s and internal/identity/document.go are one document: a release is added to both", documentFile)
}

// TestTheReleasesGiveWhatLoftAsks: what every release gave together is what
// Loft asks of roster now, each method once -- so a roster whose `standing`,
// `reach` or `tenancy` asks one more, or a call Loft newly makes, fails here
// until a release says so, and so does a method nothing asks.
func TestTheReleasesGiveWhatLoftAsks(t *testing.T) {
	x := require.New(t)
	allow, itself, serves := []string{}, []string{}, []string{}
	for _, r := range document.Releases {
		allow = append(allow, r.Allow...)
		itself = append(itself, r.Itself...)
		serves = append(serves, r.Serves...)
	}
	const how = "a method Loft newly asks is a new release at the end of `document` and of deploy/roster/app.yaml, " +
		"never an edit of one that shipped: a tenant recorded at that one is given nothing. " +
		"One Loft no longer asks is still in the tenants that had it, and is a decision to make"
	x.ElementsMatch(AllowMethods, allow, how)
	x.ElementsMatch(ownVerbs, itself, how)
	x.ElementsMatch([]string{LoftMethods}, serves, how)
	x.ElementsMatch(AgentMethods, slices.Concat(allow, itself), "what Loft's key is held to is what the document says it calls")
}

// TestLoftIsInstalledFromItsDocument is the roster in this process given
// [document]: which release its tenant records, and what a later one gives.
func TestLoftIsInstalledFromItsDocument(t *testing.T) {
	tref := rstr.TenantRef_builder{Alias: z.Ptr(DefaultTenant)}.Build()
	// open is that roster with a tenant in it that nothing is installed in yet.
	open := func(t *testing.T) *Store {
		t.Helper()
		s := embeddedStore(t)
		_, err := s.em.r.Seed(t.Context(), rosterembedded.Seeding{Tenant: DefaultTenant, Holder: "kim"})
		require.NoError(t, err)
		return s
	}
	recorded := func(t *testing.T, s *Store) string {
		t.Helper()
		h, err := s.em.own.Holder().Get(t.Context(), rstr.HolderGetRequest_builder{
			Ref: rstr.HolderRef_builder{Slug: rstr.HolderRefBySlug_builder{Alias: z.Ptr(Agent), Tenant: tref}.Build()}.Build(),
		}.Build())
		require.NoError(t, err)
		return h.GetLabels()[rstr.LabelAppRelease]
	}
	role := func(alias string) *rstr.RoleRef {
		return rstr.RoleRef_builder{Slug: rstr.RoleRefBySlug_builder{Alias: z.Ptr(alias), Tenant: tref}.Build()}.Build()
	}
	methods := func(t *testing.T, s *Store, alias string) []string {
		t.Helper()
		r, err := s.em.own.Role().Get(t.Context(), rstr.RoleGetRequest_builder{Ref: role(alias)}.Build())
		require.NoError(t, err)
		return r.GetMethods()
	}
	narrow := func(t *testing.T, s *Store, method string) {
		t.Helper()
		_, err := s.em.own.Role().Narrow(t.Context(), rstr.RoleNarrowRequest_builder{Ref: role("loft-app"), Methods: []string{method}}.Build())
		require.NoError(t, err)
	}
	// written is how many writes roster's trail has.
	written := func(t *testing.T, s *Store) int {
		t.Helper()
		n, after := 0, ""
		for {
			vs, err := s.em.own.Audit().List(t.Context(), rstr.AuditListRequest_builder{Size: 100, After: after}.Build())
			require.NoError(t, err)
			n += len(vs.GetItems())
			if after = vs.GetNext(); after == "" {
				return n
			}
		}
	}
	newest := len(document.Releases)
	const taken = rstr.EmailService_Get_FullMethodName
	left := slices.DeleteFunc(slices.Clone(AllowMethods), func(m string) bool { return m == taken })

	t.Run("a tenant it is new in has the newest release, and a second start writes nothing", func(t *testing.T) {
		x := require.New(t)
		ctx := t.Context()
		drv, dsn := pdtest.DB(t)
		c := Config{Db: config.DbConfig{Driver: drv, Dsn: dsn}}
		s, err := Open(ctx, c, "", slog.Default())
		x.NoError(err)
		_, _, _, err = s.MakeTenant(ctx, "", "kim", "Kim")
		x.NoError(err)
		x.Equal(strconv.Itoa(newest), recorded(t, s))
		x.ElementsMatch(AllowMethods, methods(t, s, "loft-app"))
		x.Equal([]string{LoftMethods}, methods(t, s, "loft-everything"))
		n := written(t, s)
		x.NotZero(n)
		x.NoError(s.Close())

		s, err = Open(ctx, c, "", slog.Default())
		x.NoError(err)
		t.Cleanup(func() { s.Close() })
		_, err = s.Lookup(ctx, "kim")
		x.NoError(err, "asked as Loft, which installs it")
		x.True(s.agents[DefaultTenant])
		x.Equal(n, written(t, s))
	})

	t.Run("one it was installed in with the lists is recorded, and left as it is", func(t *testing.T) {
		x := require.New(t)
		ctx := t.Context()
		s := open(t)
		_, err := s.em.r.Install(ctx, rosterembedded.App{Name: Agent, Tenant: DefaultTenant, Allow: AllowMethods, Serves: []string{LoftMethods}})
		x.NoError(err)
		x.Empty(recorded(t, s), "the lists record no release")
		narrow(t, s, taken)

		x.NoError(s.em.agent(ctx, DefaultTenant, document))
		x.Equal(strconv.Itoa(newest), recorded(t, s))
		x.ElementsMatch(left, methods(t, s, "loft-app"))
	})

	t.Run("a release more gives what it added, and nothing the tenant took out", func(t *testing.T) {
		x := require.New(t)
		ctx := t.Context()
		s := open(t)
		x.NoError(s.em.agent(ctx, DefaultTenant, document))
		narrow(t, s, taken)

		const added = rstr.HolderService_Portrait_FullMethodName
		next := document
		next.Releases = append(slices.Clone(document.Releases), rosterembedded.Release{Allow: []string{added}})
		x.NoError(s.em.agent(ctx, DefaultTenant, next))
		x.Equal(strconv.Itoa(newest+1), recorded(t, s))
		x.ElementsMatch(append(slices.Clone(left), added), methods(t, s, "loft-app"))

		// The build before, started again: what the tenant had stays.
		x.NoError(s.em.agent(ctx, DefaultTenant, document))
		x.Equal(strconv.Itoa(newest+1), recorded(t, s))
		x.ElementsMatch(append(slices.Clone(left), added), methods(t, s, "loft-app"))
	})
}
