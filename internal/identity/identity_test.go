package identity

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"sync/atomic"
	"testing"
	"time"

	"github.com/lesomnus/xli/cfg/ref"
	"github.com/lesomnus/z"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"

	"github.com/lesomnus/payday/auth"
	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/payday/pdtest"
	"github.com/lesomnus/payday/spin"
	"github.com/lesomnus/roster/relying"
	"github.com/lesomnus/roster/rostertest"
	"github.com/lesomnus/roster/rstr"
	"github.com/lesomnus/roster/server/keys"
	"github.com/lesomnus/roster/tenancy"
)

const pw = "correct horse battery staple"

// embeddedStore is roster in this process, on a database of its own.
func embeddedStore(t *testing.T) *Store {
	t.Helper()
	drv, dsn := pdtest.DB(t)
	s, err := Open(t.Context(), Config{Db: config.DbConfig{Driver: drv, Dsn: dsn}}, t.TempDir(), slog.Default())
	require.NoError(t, err)
	t.Cleanup(func() { s.Close() })

	return s
}

// TestTheRosterInThisProcessIsLoftsOwn is the embedded roster: its tenant is
// made here, its people are made and given passwords here, and what it says
// of them is what a session is held to.
func TestTheRosterInThisProcessIsLoftsOwn(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	s := embeddedStore(t)
	x.True(s.Embedded())

	_, err := s.Verify(ctx, "kim", "anything")
	x.ErrorIs(err, ErrNoTenant, "a sign-in before there is anywhere to sign in to")

	made, kim, secret, err := s.MakeTenant(ctx, "", "kim", "Kim")
	x.NoError(err)
	x.NotEmpty(secret, "the first person's password is shown once")
	x.Equal(DefaultTenant, kim.TenantAlias)
	x.Equal(Tenant{Id: kim.Tenant, Alias: DefaultTenant}, made, "named nothing")
	x.Equal("Kim", kim.Name, "the first person is called what they were made as")
	_, _, _, err = s.MakeTenant(ctx, "", "lee", "")
	x.Error(err, "a second tenant")

	t.Run("a password is checked there", func(t *testing.T) {
		x := require.New(t)

		p, err := s.Verify(ctx, "kim", secret)
		x.NoError(err)
		x.Equal(kim, p)

		_, err = s.Verify(ctx, "kim", "not it")
		x.ErrorIs(err, ErrRefused)
		_, err = s.Verify(ctx, "nobody", secret)
		x.ErrorIs(err, ErrRefused, "nobody by that name is the same answer as a wrong password")
	})

	t.Run("Loft is an app there, installed as at a roster beside it", func(t *testing.T) {
		x := require.New(t)

		own := s.em.own
		tref := rstr.TenantRef_builder{Alias: z.Ptr(DefaultTenant)}.Build()
		h, err := own.Holder().Get(ctx, rstr.HolderGetRequest_builder{
			Ref: rstr.HolderRef_builder{Slug: rstr.HolderRefBySlug_builder{Alias: z.Ptr(Agent), Tenant: tref}.Build()}.Build(),
		}.Build())
		x.NoError(err)
		role := func(alias string) *rstr.Role {
			r, err := own.Role().Get(ctx, rstr.RoleGetRequest_builder{
				Ref: rstr.RoleRef_builder{Slug: rstr.RoleRefBySlug_builder{Alias: z.Ptr(alias), Tenant: tref}.Build()}.Build(),
			}.Build())
			x.NoError(err, alias)
			return r
		}
		app := role("loft-app")
		x.ElementsMatch(AllowMethods, app.GetMethods(), "roster's role for Loft names what it asks roster, and not the verbs over its own roles")
		x.False(app.HasApp(), "loft-app is roster's")
		everything := role("loft-everything")
		x.Equal([]string{LoftMethods}, everything.GetMethods())
		x.Equal(h.GetId(), everything.GetApp().GetId(), "loft-everything is Loft's")
		administers := role(rstr.RoleAppAdministrator)

		bound := func(r *rstr.Role) [][]byte {
			vs, err := own.Binding().List(ctx, rstr.BindingListRequest_builder{
				Filters: []*rstr.BindingFilter{rstr.BindingFilter_builder{Role: rstr.RoleRef_builder{Id: r.GetId()}.Build()}.Build()},
			}.Build())
			x.NoError(err)
			out := [][]byte{}
			for _, v := range vs.GetItems() {
				out = append(out, v.GetHolder().GetId())
			}
			return out
		}
		x.Equal([][]byte{h.GetId()}, bound(app))
		x.Equal([][]byte{h.GetId()}, bound(everything), "nobody is named to administer Loft on the roster in this process")
		x.Equal([][]byte{h.GetId()}, bound(administers), "app-administrator, for Loft, is Loft's alone")
	})

	t.Run("the tenant is where everybody is", func(t *testing.T) {
		x := require.New(t)

		d, err := s.Tenant(ctx)
		x.NoError(err)
		x.Equal(made, d)
		again, err := s.EnsureTenant(ctx, d)
		x.NoError(err)
		x.Equal(d, again, "a tenant there already is made again")
		_, err = s.EnsureTenant(ctx, Tenant{Id: pdid.New(pdid.Domain(1)), Alias: DefaultTenant})
		x.Error(err, "the tenant there is another workspace")
		again, err = s.EnsureTenant(ctx, Tenant{Id: d.Id, Alias: "acme"})
		x.NoError(err)
		x.Equal(d, again, "at the address this deployment serves, whatever the workspace's said: the workspace takes roster's (D86)")

		p, err := s.Lookup(ctx, "kim")
		x.NoError(err)
		x.Equal(kim, p)
		p, err = s.ById(ctx, kim.Id.String())
		x.NoError(err)
		x.Equal(kim, p)
		_, err = s.ById(ctx, pdid.New(pdid.Domain(1)).String())
		x.ErrorIs(err, ErrNoPerson)
	})

	t.Run("somebody is made, given a password and given another", func(t *testing.T) {
		x := require.New(t)

		lee, err := s.AddPerson(ctx, "lee", "Lee", pdid.Nil)
		x.NoError(err)
		x.Equal(kim.Tenant, lee.Tenant)
		_, err = s.Verify(ctx, "lee", pw)
		x.ErrorIs(err, ErrRefused, "somebody nobody gave a password signs in with none")

		x.NoError(s.SetPassword(ctx, lee.Id, pw))
		p, err := s.Verify(ctx, "lee", pw)
		x.NoError(err)
		x.Equal(lee, p)

		fresh, err := s.IssuePassword(ctx, lee.Id)
		x.NoError(err)
		_, err = s.Verify(ctx, "lee", pw)
		x.ErrorIs(err, ErrRefused, "the password before the one issued")
		_, err = s.Verify(ctx, "lee", fresh)
		x.NoError(err)
	})

	t.Run("and roster's word on them is what a session is held to", func(t *testing.T) {
		x := require.New(t)

		began := time.Now()
		st, err := s.StandingOf(ctx, kim.Id)
		x.NoError(err)
		x.True(st.Good(began))

		x.NoError(s.Invalidate(ctx, kim.Id))
		st, err = s.StandingOf(ctx, kim.Id)
		x.NoError(err)
		x.False(st.Good(began), "signed out everywhere, and a session from before is still good")
		x.True(st.Good(time.Now().Add(time.Second)), "and one that began after it is not")

		x.NoError(s.Disable(ctx, kim.Id))
		st, err = s.StandingOf(ctx, kim.Id)
		x.NoError(err)
		x.False(st.Good(time.Now().Add(time.Second)), "suspended, and good")
		_, err = s.Verify(ctx, "kim", secret)
		x.ErrorIs(err, ErrRefused, "somebody suspended signed in")
		after := time.Now().Add(time.Second)
		x.ErrorIs(s.Held(ctx, kim.Id, after), ErrRefused, "a session of somebody suspended")

		x.NoError(s.Enable(ctx, kim.Id))
		_, err = s.Verify(ctx, "kim", secret)
		x.NoError(err)
		x.NoError(s.Held(ctx, kim.Id, after), "enabled here, and good at once rather than once what was known of it ran out")

		_, err = s.StandingOf(ctx, pdid.New(pdid.Domain(1)))
		x.ErrorIs(err, ErrNoPerson)
	})

	t.Run("somebody forgotten is nobody there, and their login is free", func(t *testing.T) {
		x := require.New(t)

		park, err := s.AddPerson(ctx, "park", "Park", pdid.Nil)
		x.NoError(err)
		x.NoError(s.SetPassword(ctx, park.Id, pw))
		// Erased the way roster erases -- softly, keeping who they were --
		// which is what a deployment from before forgetting has.
		choi, err := s.AddPerson(ctx, "choi", "Choi", pdid.Nil)
		x.NoError(err)
		x.NoError(s.AddAddress(ctx, choi.Id, "choi@home.example", false))
		_, err = s.em.own.Holder().Erase(ctx, rstr.HolderRef_builder{Id: choi.Id.Bytes()}.Build())
		x.NoError(err)
		x.Equal([]string{"choi@home.example"}, addressesOf(t, s, choi.Id), "somebody erased and not forgotten is still somebody there")

		x.NoError(s.ForgetPerson(ctx, park.Id))
		_, err = s.Verify(ctx, "park", pw)
		x.ErrorIs(err, ErrRefused)
		_, err = s.Lookup(ctx, "park")
		x.ErrorIs(err, ErrNoPerson)

		x.NoError(s.ForgetPerson(ctx, choi.Id))
		x.Empty(addressesOf(t, s, choi.Id), "somebody erased is out of reach of a forgetting")
		_, err = s.AddPerson(ctx, "choi", "Choi again", pdid.Nil)
		x.NoError(err)

		x.NoError(s.ForgetPerson(ctx, park.Id), "forgetting twice")
		x.NoError(s.ForgetPerson(ctx, pdid.New(pdid.Domain(1))), "forgetting nobody")

		_, err = s.AddPerson(ctx, "park", "Park again", pdid.Nil)
		x.NoError(err, "the login of somebody forgotten is not free")
	})
}

// addressesOf is the addresses the embedded roster has of somebody, erased or
// not: what an erasure leaves and a forgetting destroys.
func addressesOf(t *testing.T, s *Store, who pdid.Id) []string {
	t.Helper()
	vs, err := s.em.own.Email().List(t.Context(), rstr.EmailListRequest_builder{
		Filters: []*rstr.EmailFilter{rstr.EmailFilter_builder{Holder: rstr.HolderRef_builder{Id: who.Bytes()}.Build()}.Build()},
	}.Build())
	require.NoError(t, err)
	out := []string{}
	for _, v := range vs.GetItems() {
		out = append(out, v.GetAddress())
	}
	return out
}

// TestTheRosterInThisProcessServesTheTenantItIsTold: `auth.roster.tenant`
// names the tenant the roster in this process makes and serves, and its name
// is what the workspace is called (D85).
func TestTheRosterInThisProcessServesTheTenantItIsTold(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	drv, dsn := pdtest.DB(t)
	s, err := Open(ctx, Config{Db: config.DbConfig{Driver: drv, Dsn: dsn}, Tenant: "acme"}, t.TempDir(), slog.Default())
	x.NoError(err)
	t.Cleanup(func() { s.Close() })

	made, kim, _, err := s.MakeTenant(ctx, "ACME 연구소", RosterAdministrator, "")
	x.NoError(err)
	x.Equal("acme", made.Alias)
	x.Equal("ACME 연구소", made.Name)
	x.Equal(made.Id, kim.Tenant)
	x.Equal(RosterAdministrator, kim.Alias, "the administrator roster makes every tenant with")
	x.Equal(RosterAdministrator, kim.Name, "called by their login, named nothing else")
}

// TestTheRosterInThisProcessOutlivesItsHousekeeping is the embedded roster
// once its housekeeping has stopped. Under a lease that is whenever the lease
// is lost -- the database gone for a moment -- and it starts again when the
// lease is held again, while every session this process serves is checked at
// roster all along: the server is not the housekeeping's to stop.
func TestTheRosterInThisProcessOutlivesItsHousekeeping(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	s := embeddedStore(t)
	_, kim, secret, err := s.MakeTenant(ctx, "", "kim", "Kim")
	x.NoError(err)

	for i := range 2 {
		run, stop := context.WithCancel(ctx)
		done := make(chan error, 1)
		go func() { done <- spin.Run(run, slices.Values(s.Spinners())) }()
		stop()
		<-done

		p, err := s.Verify(ctx, "kim", secret)
		x.NoError(err, "a sign-in after the housekeeping stopped %d times", i+1)
		x.Equal(kim, p)
	}
}

// TestTheRosterInThisProcessWritesItsRecordInEveryProcess: its loops are
// handed over one by one, so the one roster runs in every process -- what
// writes the reads its access record queued -- runs in a process that holds
// no lease, and not only in the one that holds the deployment's.
func TestTheRosterInThisProcessWritesItsRecordInEveryProcess(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	s := embeddedStore(t)
	_, kim, _, err := s.MakeTenant(ctx, "", "kim", "Kim")
	x.NoError(err)

	run, stop := context.WithCancel(ctx)
	done := make(chan error, 1)
	go func() { done <- spin.Run(run, slices.Values(s.Spinners()), spin.WithLease(spin.Nowhere())) }()
	t.Cleanup(func() {
		stop()
		<-done
	})

	// Kim read as Loft reads everybody, which is a row of roster's record.
	_, err = s.Lookup(ctx, "kim")
	x.NoError(err)
	x.Eventually(func() bool { return reads(t, s, kim.Id) > 0 }, 5*time.Second, 50*time.Millisecond,
		"what the roster in this process queued waited for a process holding a lease")
}

// reads is how many rows of the embedded roster's access record are of
// somebody.
func reads(t *testing.T, s *Store, who pdid.Id) int {
	t.Helper()
	vs, err := s.em.own.Access().List(t.Context(), rstr.AccessListRequest_builder{}.Build())
	require.NoError(t, err)
	n := 0
	for _, v := range vs.GetItems() {
		if slices.ContainsFunc(v.GetSubjects(), func(b []byte) bool { return string(b) == string(who.Bytes()) }) {
			n++
		}
	}
	return n
}

// TestTheRosterInThisProcessWritesItsRecordAsItCloses: a process that runs no
// loop -- a command at a shell -- has what it read of somebody on roster's
// record once it is closed.
func TestTheRosterInThisProcessWritesItsRecordAsItCloses(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	drv, dsn := pdtest.DB(t)
	c := Config{Db: config.DbConfig{Driver: drv, Dsn: dsn}}
	s, err := Open(ctx, c, "", slog.Default())
	x.NoError(err)
	_, kim, _, err := s.MakeTenant(ctx, "", "kim", "Kim")
	x.NoError(err)
	_, err = s.Lookup(ctx, "kim")
	x.NoError(err)
	x.Zero(reads(t, s, kim.Id), "written with no loop to write it, so this proves nothing")
	x.NoError(s.Close())

	s, err = Open(ctx, c, "", slog.Default())
	x.NoError(err)
	t.Cleanup(func() { s.Close() })
	x.Positive(reads(t, s, kim.Id))
}

// external is a roster deployment of its own, served on a TCP listener the way
// a roster operator stands one up (roster's `rostertest`): a tenant acme with
// kim in it, Loft installed into it as docs/dev/identity.md installs it,
// administered by acme's administrator -- with the lists its document comes to,
// since `rostertest` takes no document -- and the tenant's own key for it (roster's docs/apps.md, shape C).
type external struct {
	*rostertest.External

	// key is acme's own key for Loft's holder there, and pass kim's password.
	key, pass string
}

func newExternal(t *testing.T) *external {
	t.Helper()
	e := &external{External: rostertest.NewExternal(t, rostertest.App(Agent), rostertest.Allow(AllowMethods...), rostertest.Serves(LoftMethods))}
	e.pass = e.Password(t, e.Kim)
	// `rostertest`'s own key (`TenantKey`) lists what Loft is installed with;
	// Loft's lists the verbs over its own roles as well ([AgentMethods]).
	k, err := e.Server.Ungated.ApiKey().Issue(t.Context(), rstr.ApiKeyIssueRequest_builder{
		Holder: rstr.HolderRef_builder{Id: e.App.Bytes()}.Build(), Name: "loft", Methods: AgentMethods,
	}.Build())
	require.NoError(t, err)
	e.key = k.GetToken()

	return e
}

func (e *external) open(t *testing.T, key, tenant string) *Store {
	t.Helper()
	s, err := Open(t.Context(), Config{Addr: e.Addr, Insecure: true, Key: key, Tenant: tenant}, "", slog.Default())
	require.NoError(t, err)
	t.Cleanup(func() { s.Close() })

	return s
}

// rosterUnder is one of the two places this deployment's people can be --
// the roster in this process, or one of its own over TCP with the key it gave
// -- with somebody in it, and roster's own door to them: what its operator
// does there, which this deployment is not told of until it asks again.
type rosterUnder struct {
	name   string
	s      *Store
	person pdid.Id
	login  string
	pass   string
	// makes says whether people are made from here.
	makes bool
	// invalidate signs them out everywhere, and suspend suspends them.
	invalidate, suspend func(t *testing.T)
	// own is roster's own door, for what a person does there and nobody here.
	own func() rstr.Server
}

func bothRosters(t *testing.T) []rosterUnder {
	t.Helper()
	ctx := t.Context()

	em := embeddedStore(t)
	_, kim, secret, err := em.MakeTenant(ctx, "", "kim", "Kim")
	require.NoError(t, err)
	inProcess := rstr.HolderRef_builder{Id: kim.Id.Bytes()}.Build()

	e := newExternal(t)

	return []rosterUnder{
		{
			name: "in this process", s: em, person: kim.Id, login: "kim", pass: secret, makes: true,
			own: func() rstr.Server { return em.em.own },
			invalidate: func(t *testing.T) {
				_, err := em.em.own.Holder().Invalidate(ctx, rstr.HolderInvalidateRequest_builder{Ref: inProcess}.Build())
				require.NoError(t, err)
			},
			suspend: func(t *testing.T) {
				_, err := em.em.own.Holder().Disable(ctx, rstr.HolderDisableRequest_builder{Ref: inProcess}.Build())
				require.NoError(t, err)
			},
		},
		{
			name: "of its own", s: e.open(t, e.key, "acme"), person: e.Kim, login: "kim", pass: e.pass, makes: false,
			own:        func() rstr.Server { return e.Server.Ungated },
			invalidate: func(t *testing.T) { e.SignOutEverywhere(t, e.Kim) },
			suspend:    func(t *testing.T) { e.Suspend(t, e.Kim) },
		},
	}
}

// TestTheSameIdentityOnEitherRoster: what this deployment asks of roster, and
// holds a session to, is the same whichever roster its people are in (plan
// M2) -- a password checked, somebody found by their identifier, signed out
// everywhere and suspended reaching a session -- and a suspension nobody told
// it of reaches a session already open no later than [HeldTtl] after roster
// was last asked.
func TestTheSameIdentityOnEitherRoster(t *testing.T) {
	for _, r := range bothRosters(t) {
		t.Run(r.name, func(t *testing.T) {
			x := require.New(t)
			ctx := t.Context()
			s := r.s
			now := time.Now()
			s.now = func() time.Time { return now }

			p, err := s.Verify(ctx, r.login, r.pass)
			x.NoError(err)
			x.Equal(r.person, p.Id)
			// A session, from the sign-in on.
			began := time.Now()
			_, err = s.Verify(ctx, r.login, "not it")
			x.ErrorIs(err, ErrRefused)
			_, err = s.Verify(ctx, "nobody", r.pass)
			x.ErrorIs(err, ErrRefused, "nobody by that name is the same answer as a wrong password")

			p, err = s.ById(ctx, r.person.String())
			x.NoError(err)
			x.Equal(r.login, p.Alias)
			_, err = s.ById(ctx, pdid.New(pdid.Domain(1)).String())
			x.ErrorIs(err, ErrNoPerson)

			x.NoError(s.Held(ctx, r.person, began))

			// Signed out everywhere, and asked again: the sessions from
			// before end, and one after is good.
			r.invalidate(t)
			s.Recheck(r.person)
			x.ErrorIs(s.Held(ctx, r.person, began), ErrRefused, "a session from before")
			after := time.Now().Add(time.Second)
			x.NoError(s.Held(ctx, r.person, after), "and one that began after it")

			// Suspended, and nobody told: believed as roster last said for
			// HeldTtl, and refused once that is over.
			r.suspend(t)
			now = now.Add(HeldTtl - time.Second)
			x.NoError(s.Held(ctx, r.person, after), "what roster said last, within HeldTtl")
			now = now.Add(2 * time.Second)
			x.ErrorIs(s.Held(ctx, r.person, after), ErrRefused, "suspended, and no later than HeldTtl")
			_, err = s.Verify(ctx, r.login, r.pass)
			x.ErrorIs(err, ErrRefused, "and no sign-in")

			// People are made from here, or are roster's to make.
			_, err = s.AddPerson(ctx, "lee", "Lee", pdid.Nil)
			if r.makes {
				x.NoError(err)
			} else {
				x.ErrorIs(err, ErrExternal)
			}
		})
	}
}

// TestAKeyFromATerminalIsItsPersonOnEitherRoster: a key of roster's for Loft is
// read as whose it is, held to the methods it names, whichever roster it is of
// (D98) -- and a sign-in that names none is all its person may do, where a key
// made for a script that names none is nothing.
func TestAKeyFromATerminalIsItsPersonOnEitherRoster(t *testing.T) {
	const get, me = "/loft.AssetService/Get", "/loft.PartyService/Me"
	for _, r := range bothRosters(t) {
		t.Run(r.name, func(t *testing.T) {
			x := require.New(t)
			ctx := t.Context()
			own := r.own()
			_, d, err := r.s.inTenant(ctx)
			x.NoError(err)
			app := rstr.HolderRef_builder{Slug: rstr.HolderRefBySlug_builder{Alias: z.Ptr(Agent), Tenant: rstr.TenantRef_builder{Id: d.Id.Bytes()}.Build()}.Build()}.Build()
			key := func(signIn bool, methods ...string) string {
				token, sum, err := keys.Mint(keys.PrefixTenant)
				x.NoError(err)
				_, err = own.ApiKey().Add(ctx, rstr.ApiKeyAddRequest_builder{
					Holder: rstr.HolderRef_builder{Id: r.person.Bytes()}.Build(), App: app,
					Alias: "k-" + pdid.New(pdid.Domain(1)).String(), Secret: sum, Methods: methods, SignIn: z.Ptr(signIn),
				}.Build())
				x.NoError(err)
				return token
			}

			h, err := r.s.Bearer(ctx, "", "", "")
			x.NoError(err)
			read := func(token string) (auth.Identity, error) {
				return h.Handle(metadata.NewIncomingContext(ctx, metadata.Pairs(auth.Header, auth.BearerScheme+" "+token)))
			}
			id, err := read(key(true))
			x.NoError(err)
			x.Equal(r.person.String(), id.Id)
			x.True(id.Grant.IsWhole(), "a sign-in is its person")
			id, err = read(key(true, get))
			x.NoError(err)
			x.True(id.Grant.Allows(get))
			x.False(id.Grant.Allows(me), "narrowed to what it names")
			id, err = read(key(false))
			x.NoError(err)
			x.False(id.Grant.Allows(me), "a script's that names nothing allows nothing")

			_, err = read(key(true)[:20])
			x.ErrorIs(err, auth.ErrUnknownToken)
			_, err = h.Handle(ctx)
			x.ErrorIs(err, auth.ErrNoCredential, "no bearer is the next handler's")

			// Signed out everywhere, a terminal is too, once what roster said of
			// the key is no longer kept; a script's key is not signed in.
			good, scripts := key(true), key(false, get)
			now := time.Now()
			r.s.now = func() time.Time { return now }
			_, err = read(good)
			x.NoError(err)
			r.invalidate(t)
			now = now.Add(relying.KeyTtl)
			_, err = read(good)
			x.ErrorIs(err, auth.ErrUnknownToken)
			_, err = read(scripts)
			x.NoError(err)

			good = key(true)
			_, err = read(good)
			x.NoError(err)
			r.suspend(t)
			r.s.Recheck(r.person)
			_, err = read(good)
			x.Equal(codes.Unauthenticated, status.Code(err), "%v", err)
		})
	}
}

// cutting is roster as a store asks it, over a connection of its own: one that
// counts every asking, answers none while roster is `down`, and ends the call
// that asks -- as a page left half loaded ends it, or as it runs out of its
// own time -- at the asking `cut` names.
type cutting struct {
	asked atomic.Int32
	down  atomic.Bool
	cut   atomic.Pointer[cut]
}

// cut is where the next call that asks roster ends, and how: at an asking of
// `method`, or at its first for "".
type cut struct {
	method string
	end    func()
}

func cutBy(t *testing.T, s *Store) *cutting {
	t.Helper()
	c := &cutting{}
	opts := []grpc.DialOption{
		grpc.WithUnaryInterceptor(func(ctx context.Context, method string, req, res any, cc *grpc.ClientConn, invoke grpc.UnaryInvoker, opts ...grpc.CallOption) error {
			c.asked.Add(1)
			if v := c.cut.Load(); v != nil && (v.method == "" || v.method == method) && c.cut.CompareAndSwap(v, nil) {
				v.end()
			}
			if c.down.Load() {
				return status.Error(codes.Unavailable, "connection refused")
			}
			return invoke(ctx, method, req, res, cc, opts...)
		}),
	}
	var conn *grpc.ClientConn
	var err error
	if s.em != nil {
		conn, err = s.em.r.Dial(opts...)
	} else {
		conn, err = tenancy.Dial(s.cfg.Addr, tenancy.Dialing{Insecure: true, Options: opts})
	}
	require.NoError(t, err)
	require.NoError(t, s.conn.Close())
	// Closed with the store, and what is asked again is asked on it.
	s.conn = conn
	require.NoError(t, s.keepAsking())

	return c
}

// TestACallThatEndsWhileRosterIsAskedSaysNothingOfRoster: a call that ends
// while roster is being asked about its member -- its page was left half
// loaded, or it ran out of its own time -- is not roster failing to answer,
// and the member's next call is served at once. Kept as roster's failing, it
// refused every call the member made for HeldRetry: two tests of loft#233's
// e2e that had nothing to do with each other failed on it. So whatever the
// call was cut short asking -- the tenant, whose the key is, or the member --
// and on either roster.
//
// A roster that cannot be asked is still a refusal, and is still not asked
// again for HeldRetry.
func TestACallThatEndsWhileRosterIsAskedSaysNothingOfRoster(t *testing.T) {
	for _, r := range bothRosters(t) {
		t.Run(r.name, func(t *testing.T) {
			x := require.New(t)
			ctx := t.Context()
			s := r.s
			now := time.Now()
			s.now = func() time.Time { return now }
			began := time.Now().Add(time.Second)
			c := cutBy(t, s)

			// Left half loaded: at the first thing it asks roster, whatever
			// that is, and at asking about the member.
			for _, at := range []string{"", rstr.HolderService_Get_FullMethodName} {
				s.Recheck(r.person)
				cctx, leave := context.WithCancel(ctx)
				c.cut.Store(&cut{method: at, end: leave})
				x.ErrorIs(s.Held(cctx, r.person, began), context.Canceled, "cut short at %q", at)
				x.Nil(c.cut.Load(), "it ended asking roster")
				x.NoError(s.Held(ctx, r.person, began), "the next call, cut short at %q", at)
			}

			// Out of its own time.
			s.Recheck(r.person)
			cctx, cancel := context.WithTimeout(ctx, 100*time.Millisecond)
			defer cancel()
			c.cut.Store(&cut{method: rstr.HolderService_Get_FullMethodName, end: func() { <-cctx.Done() }})
			x.ErrorIs(s.Held(cctx, r.person, began), context.DeadlineExceeded)
			x.NoError(s.Held(ctx, r.person, began), "the next call, after one that ran out of time")

			// Roster's own failing is a refusal, and kept as one.
			s.Recheck(r.person)
			c.down.Store(true)
			x.ErrorIs(s.Held(ctx, r.person, began), ErrUnreachable)
			c.down.Store(false)
			asked := c.asked.Load()
			x.ErrorIs(s.Held(ctx, r.person, began), ErrUnreachable, "within HeldRetry, as it was")
			x.Equal(asked, c.asked.Load(), "roster asked again within HeldRetry")
			now = now.Add(HeldRetry)
			x.NoError(s.Held(ctx, r.person, began), "and asked again once it is over")
		})
	}
}

// TestARosterThatCouldNotSayWhoseTheKeyIsIsAskedAgainInAWhile: a roster of its
// own that cannot be asked as a deployment first asks it -- whose its key is,
// which everything it asks after waits on -- is not asked again by every call
// that comes, and is once [tenancy.UnknownRetry] is over.
func TestARosterThatCouldNotSayWhoseTheKeyIsIsAskedAgainInAWhile(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	e := newExternal(t)
	s := e.open(t, e.key, "")
	now := time.Now()
	s.now = func() time.Time { return now }
	c := cutBy(t, s)

	c.down.Store(true)
	_, err := s.Tenant(ctx)
	x.Equal(codes.Unavailable, status.Code(err), "%v", err)
	x.EqualValues(1, c.asked.Load())
	c.down.Store(false)
	_, err = s.Tenant(ctx)
	x.Equal(codes.Unavailable, status.Code(err), "%v", err)
	x.EqualValues(1, c.asked.Load(), "asked again at once")

	now = now.Add(tenancy.UnknownRetry)
	d, err := s.Tenant(ctx)
	x.NoError(err)
	x.Equal(e.Acme, d.Id)
}

// TestARosterOfItsOwnIsReachedWithTheKeyItGave is the external roster, the
// default: the tenant's own key, on the holder installing Loft made there,
// and the tenant it serves is the key's (D85). People are roster's to make
// there.
func TestARosterOfItsOwnIsReachedWithTheKeyItGave(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	e := newExternal(t)
	s := e.open(t, e.key, "")
	x.False(s.Embedded())

	d, err := s.Tenant(ctx)
	x.NoError(err)
	x.Equal(Tenant{Id: e.Acme, Alias: "acme", Name: "ACME"}, d, "the key's own")

	p, err := s.Verify(ctx, "kim", e.pass)
	x.NoError(err)
	x.Equal(e.Kim, p.Id)
	x.Equal(e.Acme, p.Tenant)
	x.Equal("acme", p.TenantAlias)
	_, err = s.Verify(ctx, "kim", "not it")
	x.ErrorIs(err, ErrRefused)

	p, err = s.ById(ctx, e.Kim.String())
	x.NoError(err)
	x.Equal("kim", p.Alias)
	st, err := s.StandingOf(ctx, e.Kim)
	x.NoError(err)
	x.True(st.Good(time.Now()))

	_, _, _, err = s.MakeTenant(ctx, "", "lee", "Lee")
	x.ErrorIs(err, ErrExternal)
	_, err = s.EnsureTenant(ctx, d)
	x.ErrorIs(err, ErrExternal)
	_, err = s.AddPerson(ctx, "lee", "Lee", pdid.Nil)
	x.ErrorIs(err, ErrExternal)
	_, err = s.IssuePassword(ctx, e.Kim)
	x.ErrorIs(err, ErrExternal)

	t.Run("a tenant named is held to the key's", func(t *testing.T) {
		x := require.New(t)

		p, err := e.open(t, e.key, "acme").Verify(ctx, "kim", e.pass)
		x.NoError(err)
		x.Equal(e.Kim, p.Id)
		_, err = e.open(t, e.key, "beta").Verify(ctx, "kim", e.pass)
		x.ErrorContains(err, "auth.roster.tenant")
	})

	t.Run("and only a tenant's own key is a way in", func(t *testing.T) {
		x := require.New(t)

		for _, key := range []string{"", "something", "rk_a-deployment-key", e.Key} {
			_, err := Open(ctx, Config{Addr: e.Addr, Insecure: true, Key: key}, "", slog.Default())
			x.ErrorContains(err, "auth.roster.key", "%q", key)
		}
	})
}

// TestAPasswordAloneIsNoSignInForSomebodyWithASecondFactor: roster answers a
// right password for such a person with a continuation and never with ok, and
// Loft, which takes no second factor, refuses rather than signing them in on
// one -- they sign in through the issuer.
func TestAPasswordAloneIsNoSignInForSomebodyWithASecondFactor(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	e := newExternal(t)
	s := e.open(t, e.key, "")
	_, err := s.Verify(ctx, "kim", e.pass)
	x.NoError(err, "a password is all of a sign-in for them so far")

	_, err = e.Server.Ungated.Credential().Enrol(ctx, rstr.CredentialEnrolRequest_builder{
		Holder:      rstr.HolderRef_builder{Id: e.Kim.Bytes()}.Build(),
		Kind:        "webauthn",
		Attestation: securityKey(t),
	}.Build())
	x.NoError(err)

	_, err = s.Verify(ctx, "kim", e.pass)
	x.ErrorIs(err, ErrSecondFactor)
	_, err = s.Verify(ctx, "kim", "not it")
	x.ErrorIs(err, ErrRefused, "a wrong password is not told there is more to prove")
}

// securityKey is a security key registered in a browser, in the envelope
// roster takes one in (`CredentialService.Enrol`): the one second factor kept
// at roster that needs no key of the deployment's to be kept under.
func securityKey(t *testing.T) []byte {
	t.Helper()
	x := require.New(t)
	const rp, origin, challenge = "acme.example", "https://acme.example", "c29tZXRoaW5nIHRvIHNpZ24"
	k, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	x.NoError(err)
	point, err := k.PublicKey.Bytes() // 0x04, x, y
	x.NoError(err)
	id := []byte("a key of kim's")

	// COSE_Key: EC2, ES256, P-256, x and y.
	cose := slices.Concat([]byte{0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20}, point[1:33], []byte{0x22, 0x58, 0x20}, point[33:])
	// The authenticator data: whose, touched and carrying a credential, the
	// counter, no model said, and the credential.
	sum := sha256.Sum256([]byte(rp))
	data := slices.Concat(sum[:], []byte{0x41}, make([]byte, 4), make([]byte, 16), binary.BigEndian.AppendUint16(nil, uint16(len(id))), id, cose)
	x.Less(len(data), 256)
	// {"fmt": "none", "attStmt": {}, "authData": data}, in CBOR.
	attested := slices.Concat([]byte("\xa3\x63fmt\x64none\x67attStmt\xa0\x68authData\x58"), []byte{byte(len(data))}, data)
	client, err := json.Marshal(map[string]string{"type": "webauthn.create", "challenge": challenge, "origin": origin})
	x.NoError(err)

	b64 := base64.RawURLEncoding.EncodeToString
	b, err := json.Marshal(map[string]any{
		"rp_id": rp, "origins": []string{origin}, "challenge": challenge,
		"response": map[string]any{
			"id": b64(id), "rawId": b64(id), "type": "public-key",
			"response": map[string]string{"clientDataJSON": b64(client), "attestationObject": b64(attested)},
		},
	})
	x.NoError(err)
	return b
}

// overTheWire is roster's operator over the wire: what publishes to roster's
// stream is the interceptor on its served stack, and a call made through
// roster's server in this process writes the row and tells nobody.
func (e *external) overTheWire(t *testing.T) (rstr.HolderServiceClient, context.Context) {
	t.Helper()
	return rstr.NewHolderServiceClient(e.Dial(t)), auth.BearerProvider(e.Operator).Provide(t.Context())
}

// heard writes until the stream says what was written: there is nothing to
// say it has subscribed, and a write made before it has is heard by nobody.
func heard(t *testing.T, got <-chan Standing, who pdid.Id, write func() error, ok func(Standing) bool) Standing {
	t.Helper()
	deadline := time.After(10 * time.Second)
	for {
		require.NoError(t, write())
		select {
		case v := <-got:
			if v.Holder == who && ok(v) {
				return v
			}
		case <-time.After(100 * time.Millisecond):
		case <-deadline:
			t.Fatal("nothing about them came down the stream")
		}
	}
}

// follow runs roster's stream, as the deployment's follower holds it
// ([Store.Accounts]), until the test ends, and is what it handed on.
func follow(t *testing.T, s *Store) <-chan Standing {
	ctx, cancel := context.WithCancel(t.Context())
	done := make(chan struct{})
	t.Cleanup(func() { cancel(); <-done })
	got := make(chan Standing, 64)
	go func() {
		defer close(done)
		s.Accounts().Follow(ctx, func(_ context.Context, v Standing) error {
			select {
			case got <- v:
			default:
			}
			return nil
		})
	}()
	return got
}

// TestRostersWordArrivesAsItHappens: what roster says of somebody comes down
// its stream as it is said -- signed out everywhere, suspended, erased -- to a
// deployment with a roster of its own, asked as Loft asks it: with the
// tenant's own key. What the stream promises beyond that is roster's
// `standing`'s, and its tests' (`standing/follow_test.go`).
func TestRostersWordArrivesAsItHappens(t *testing.T) {
	x := require.New(t)
	e := newExternal(t)
	got := follow(t, e.open(t, e.key, ""))
	op, as := e.overTheWire(t)
	ref := rstr.HolderRef_builder{Id: e.Kim.Bytes()}.Build()

	v := heard(t, got, e.Kim, func() error {
		_, err := op.Invalidate(as, rstr.HolderInvalidateRequest_builder{Ref: ref}.Build())
		return err
	}, func(v Standing) bool { return !v.Invalidated.IsZero() })
	x.Equal(e.Acme, v.Tenant)
	x.True(v.Disabled.IsZero())
	x.True(v.Erased.IsZero())

	// Once it has been heard, once is enough.
	v = heard(t, got, e.Kim, func() error {
		_, err := op.Disable(as, rstr.HolderDisableRequest_builder{Ref: ref}.Build())
		if status.Code(err) == codes.FailedPrecondition {
			return nil
		}
		return err
	}, func(v Standing) bool { return !v.Disabled.IsZero() })
	x.False(v.Good(time.Now()))

	v = heard(t, got, e.Kim, func() error {
		_, err := op.Erase(as, ref)
		if status.Code(err) == codes.NotFound {
			return nil
		}
		return err
	}, func(v Standing) bool { return !v.Erased.IsZero() })
	x.Equal(e.Acme, v.Tenant)
}

// TestAnAccountPageIsAnExternalRostersOwn: the page where somebody manages
// how they sign in, and the console where the tenant's administrators manage
// its members, are roster's, at its front door; the roster in this process
// has neither to name.
func TestAnAccountPageIsAnExternalRostersOwn(t *testing.T) {
	x := require.New(t)
	e := newExternal(t)
	s, err := Open(t.Context(), Config{Addr: e.Addr, Insecure: true, Key: e.key, AccountUrl: "https://id.example/", ConsoleUrl: "https://id.example/console"}, "", slog.Default())
	x.NoError(err)
	t.Cleanup(func() { s.Close() })
	x.Equal("https://id.example/", s.AccountPage())
	x.Equal("https://id.example/console", s.ConsolePage())

	drv, dsn := pdtest.DB(t)
	_, err = Open(t.Context(), Config{Db: config.DbConfig{Driver: drv, Dsn: dsn}, AccountUrl: "https://id.example/"}, t.TempDir(), slog.Default())
	x.ErrorContains(err, "account_url")
	_, err = Open(t.Context(), Config{Db: config.DbConfig{Driver: drv, Dsn: dsn}, ConsoleUrl: "https://id.example/console"}, t.TempDir(), slog.Default())
	x.ErrorContains(err, "console_url")
}

// TestTheRosterInThisProcessSaysWhereItIs: it believes its callers -- it has no
// control plane -- and nothing outside this process reaches it, so it is served
// with the in-process Plain. A roster left to fall back on Plain says so with
// a warning about a port anybody might dial, which read as a hole in Loft
// (loft#56).
func TestTheRosterInThisProcessSaysWhereItIs(t *testing.T) {
	const alone = "LOFT_TEST_SAYS_WHERE_IT_IS"
	if os.Getenv(alone) != "" {
		embeddedStore(t)
		return
	}
	x := require.New(t)
	// Each is said once in a process, to its default log: in one of its own,
	// where nothing has said it yet.
	k := exec.CommandContext(t.Context(), os.Args[0], "-test.run=^"+t.Name()+"$")
	k.Env = append(os.Environ(), alone+"=1")
	out, err := k.CombinedOutput()
	x.NoError(err, "%s", out)
	x.Contains(string(out), "on a connection only this process reaches")
	x.NotContains(string(out), "auth: serving with Plain; every caller", "served with what a roster falls back on, and its warning")
}

// TestTheRostersCaIsAValue: `auth.roster.ca` is the PEM, or `${file:…}`, as
// payday's `tls.ca` is; one with no certificate in it is refused as the store
// opens, by its key, and so is one beside `insecure`, which would trust
// nothing by it. On the roster in this process it is refused as any of an
// external roster's keys is.
func TestTheRostersCaIsAValue(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()

	var pem ref.String
	x.NoError(pem.UnmarshalText([]byte("no certificate")))
	_, err := Open(ctx, Config{Addr: "127.0.0.1:1", Key: "rt_nobody", Ca: pem}, "", nil)
	x.ErrorContains(err, "auth.roster: tenancy: Ca: no certificate in it")
	_, err = Open(ctx, Config{Addr: "127.0.0.1:1", Key: "rt_nobody", Ca: pem, Insecure: true}, "", nil)
	x.ErrorContains(err, "auth.roster: tenancy: Ca: roots to trust, beside plaintext")

	var missing ref.String
	x.NoError(missing.SetFile(filepath.Join(t.TempDir(), "none.pem")))
	_, err = Open(ctx, Config{Addr: "127.0.0.1:1", Key: "rt_nobody", Ca: missing}, "", nil)
	x.ErrorContains(err, "auth.roster.ca: ")

	_, err = Open(ctx, Config{Ca: pem}, t.TempDir(), nil)
	x.ErrorContains(err, "key, ca, insecure, account_url and console_url are an external roster's")
}

// TestSomebodyTakenUpIsNotLeftWithNoWayInByWhoAskedHavingGone: whoever asked
// for a member to be made at roster goes away -- a command interrupted at a
// shell -- between the row that makes them and the password that lets them in.
// The run after takes them up where that one left them: it does not take them
// for brought in already and pass them by. And one that is brought in is left
// as they are.
func TestSomebodyTakenUpIsNotLeftWithNoWayInByWhoAskedHavingGone(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	s := embeddedStore(t)
	_, kim, _, err := s.MakeTenant(ctx, "", "kim", "Kim")
	x.NoError(err)

	lee := Adoptee{Id: pdid.New(kim.Id.Domain()), Alias: "lee", Name: "Lee"}
	cctx, leave := context.WithCancel(ctx)
	defer leave()
	own, gone := s.em.own, false
	s.em.own = atPassword{own, func() { gone = true; leave() }}
	_, err = s.Adopt(cctx, []Adoptee{lee}, "")
	s.em.own = own
	x.ErrorIs(err, context.Canceled)
	x.True(gone, "it ended at the password: %v", err)
	in, err := s.HasWayIn(ctx, lee.Id)
	x.NoError(err, "it ended before they were made, so this proves nothing")
	x.False(in)

	made, err := s.Adopt(ctx, []Adoptee{lee}, "")
	x.NoError(err)
	p, err := s.Verify(ctx, "lee", made.Passwords["lee"])
	x.NoError(err)
	x.Equal(lee.Id, p.Id)

	again, err := s.Adopt(ctx, []Adoptee{lee}, "")
	x.NoError(err)
	x.Empty(again.Passwords, "somebody with a way in is given another")
	_, err = s.Verify(ctx, "lee", made.Passwords["lee"])
	x.NoError(err)
}

// atPassword is the deployment's own door at roster with `f` run as anything
// is asked of somebody's password.
type atPassword struct {
	rstr.Server
	f func()
}

func (s atPassword) Credential() rstr.CredentialServiceServer {
	s.f()
	return s.Server.Credential()
}
