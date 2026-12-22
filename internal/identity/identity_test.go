package identity

import (
	"context"
	"crypto/rand"
	"encoding/base32"
	"encoding/base64"
	"io"
	"log/slog"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/lesomnus/xli"
	"github.com/lesomnus/xli/cfg/ref"
	"github.com/lesomnus/z"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status"

	"github.com/lesomnus/payday/access"
	"github.com/lesomnus/payday/auth"
	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/payday/pdtest"
	"github.com/lesomnus/payday/spin"
	rostercli "github.com/lesomnus/roster/cli"
	rostercmd "github.com/lesomnus/roster/cmd"
	"github.com/lesomnus/roster/rstr"
	rostercore "github.com/lesomnus/roster/server/core"
	"github.com/lesomnus/roster/server/pd"
	"github.com/lesomnus/roster/server/vouch"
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

		own := s.em.rs.Ungated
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
		app := role(rostercli.AppRole(Agent))
		x.ElementsMatch(AllowMethods, app.GetMethods(), "roster's role for Loft names what it asks roster, and not the verbs over its own roles")
		x.False(app.HasApp(), "loft-app is roster's")
		everything := role(rostercli.EveryRole(Agent))
		x.Equal([]string{LoftMethods}, everything.GetMethods())
		x.Equal(h.GetId(), everything.GetApp().GetId(), "loft-everything is Loft's")
		administers := role(rostercore.AppAdministrator)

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
		_, err = s.em.rs.Ungated.Holder().Erase(ctx, rstr.HolderRef_builder{Id: choi.Id.Bytes()}.Build())
		x.NoError(err)
		erased, err := s.em.erased(ctx)
		x.NoError(err)
		x.Contains(erased, choi.Id, "somebody erased and not forgotten is still somebody there")

		x.NoError(s.ForgetPerson(ctx, park.Id))
		_, err = s.Verify(ctx, "park", pw)
		x.ErrorIs(err, ErrRefused)
		_, err = s.Lookup(ctx, "park")
		x.ErrorIs(err, ErrNoPerson)

		x.NoError(s.ForgetPerson(ctx, choi.Id))
		erased, err = s.em.erased(ctx)
		x.NoError(err)
		x.NotContains(erased, choi.Id, "somebody erased is out of reach of a forgetting")
		_, err = s.AddPerson(ctx, "choi", "Choi again", pdid.Nil)
		x.NoError(err)

		x.NoError(s.ForgetPerson(ctx, park.Id), "forgetting twice")
		x.NoError(s.ForgetPerson(ctx, pdid.New(pdid.Domain(1))), "forgetting nobody")

		_, err = s.AddPerson(ctx, "park", "Park again", pdid.Nil)
		x.NoError(err, "the login of somebody forgotten is not free")
	})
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
	_, _, _, err := s.MakeTenant(ctx, "", "kim", "Kim")
	x.NoError(err)
	dir, err := s.em.rs.Ent.Tenant.Query().First(ctx)
	x.NoError(err)

	run, stop := context.WithCancel(ctx)
	done := make(chan error, 1)
	go func() { done <- spin.Run(run, slices.Values(s.Spinners()), spin.WithLease(spin.Nowhere())) }()
	t.Cleanup(func() {
		stop()
		<-done
	})

	w := s.em.rs.Access
	w.Queue(access.Record{
		Tenant:   pdid.Id(dir.Id),
		Action:   "/test.Reads/Somebody",
		Kind:     access.Read,
		Result:   "ok",
		At:       time.Now().UTC(),
		Subjects: []pdid.Id{pdid.New(1)},
		Count:    1,
	})
	x.Eventually(func() bool { return w.Pending() == 0 }, 5*time.Second, 50*time.Millisecond,
		"what the roster in this process queued waited for a process holding a lease")
}

// external is a roster deployment of its own -- data plane, control plane and
// a key ring for second factors -- served on a TCP listener, the way a roster
// operator stands one up: `init`, a tenant with a person in it, Loft installed
// into it and the tenant's own key for it (roster's docs/apps.md, shape C).
type external struct {
	c    rostercmd.Config
	s    *rostercmd.Server
	addr string

	// key is acme's own key for Loft's holder there. operator is this
	// roster's own operator, who suspends and erases people over the wire --
	// which is the only way the sync stream hears of it -- and admin acme's
	// own administrator, who binds and changes its roles there the same way.
	key, operator, admin string
	acme, beta           pdid.Id
	kim                  pdid.Id
}

func newExternal(t *testing.T) *external {
	t.Helper()
	x := require.New(t)
	ctx := t.Context()

	drv, dsn := pdtest.DB(t)
	cdrv, cdsn := pdtest.DB(t)
	ring := make([]byte, 32)
	_, err := rand.Read(ring)
	x.NoError(err)
	c := rostercmd.Config{
		Db:      config.DbConfig{Driver: drv, Dsn: dsn},
		Watch:   config.WatchConfig{Broker: config.BrokerMemory},
		Control: rostercmd.ControlConfig{Db: config.DbConfig{Driver: cdrv, Dsn: cdsn}},
		Vouch:   rostercmd.VouchConfig{Keys: []string{"one:" + base64.StdEncoding.EncodeToString(ring)}},
	}
	k := rostercli.NewCmdInit(&c)
	k.Writer = io.Discard
	x.NoError(k.Run(ctx, nil))

	e := &external{c: c}
	s, err := rostercmd.Build(ctx, c)
	x.NoError(err)
	for alias, id := range map[string]*pdid.Id{"acme": &e.acme, "beta": &e.beta} {
		v, err := s.Ungated.Tenant().Add(ctx, rstr.TenantAddRequest_builder{Alias: alias, Name: strings.ToUpper(alias)}.Build())
		x.NoError(err)
		*id, err = pdid.From(v.GetId())
		x.NoError(err)
	}
	kim, err := s.Ungated.Holder().Add(ctx, rstr.HolderAddRequest_builder{
		Tenant: rstr.TenantRef_builder{Id: e.acme.Bytes()}.Build(), Alias: "kim", Name: "Kim",
	}.Build())
	x.NoError(err)
	e.kim, err = pdid.From(kim.GetId())
	x.NoError(err)
	_, err = s.Ungated.Credential().Set(ctx, rstr.CredentialSetRequest_builder{
		Holder: rstr.HolderRef_builder{Id: e.kim.Bytes()}.Build(), Kind: "password", Secret: []byte(pw),
	}.Build())
	x.NoError(err)
	x.NoError(s.Close())

	// What docs/apps.md says an app that serves one tenant is given: it is
	// installed into that tenant -- acme, and not beta -- serving its methods
	// there, administered by acme's administrator, and the key is the
	// tenant's own, on the holder installing it made. The roster operator
	// `init` made is who is at the shell.
	c.Client.As = "admin"
	x.NoError(rostercli.NewCmdApp(&c).Run(ctx, []string{"install", "--tenant", "acme", "--allow", strings.Join(AllowMethods, ","), "--serves", LoftMethods, "--administer", RosterAdministrator, Agent}))
	e.key = stdoutOf(t, rostercli.NewCmdKey(&c), "add", "--tenant", "acme", "--holder", Agent, "--name", "loft", "--allow", strings.Join(AgentMethods, ","))
	e.admin = stdoutOf(t, rostercli.NewCmdKey(&c), "add", "--tenant", "acme", "--holder", "admin", "--name", "admin", "--allow", "/roster.*/*")
	e.operator = stdoutOf(t, rostercli.NewCmdControl(&c), "key", "add", "--allow",
		"/roster.HolderService/Invalidate,/roster.HolderService/Disable,/roster.HolderService/Erase,"+
			"/roster.TenantService/Get,/roster.TenantService/Update,/roster.TenantService/Close,/roster.TenantService/Restore", "operator")

	e.s, err = rostercmd.Build(ctx, c)
	x.NoError(err)
	t.Cleanup(func() { e.s.Close() })
	g, err := e.s.Grpc(ctx, rostercmd.Config{})
	x.NoError(err)
	l, err := net.Listen("tcp", "127.0.0.1:0")
	x.NoError(err)
	go g.Serve(l)
	t.Cleanup(g.Stop)
	e.addr = l.Addr().String()

	return e
}

// role patches the role acme installed Loft with to `methods`, the way the
// docs/dev/identity.md tells a roster operator to: the whole list, with `roster role patch`.
func (e *external) role(t *testing.T, methods []string) {
	t.Helper()
	x := require.New(t)
	// A command at roster's box names who runs it where there is a control
	// plane (roster#221), as docs/dev/identity.md's `roster --as` does: `init` made
	// `admin` its first operator.
	c := e.c
	c.Client.As = "admin"
	var entity *xli.Command
	for _, k := range rostercli.NewCmdEntities(&c) {
		if k.Name == "role" {
			entity = k
		}
	}
	x.NotNil(entity)
	quoted := make([]string, len(methods))
	for i, m := range methods {
		quoted[i] = `"` + m + `"`
	}
	x.NoError(entity.Run(t.Context(), []string{"patch", "@acme/" + Agent + "-app",
		`{"methods": [` + strings.Join(quoted, ",") + `], "date_updated_force": true}`}))
}

func (e *external) open(t *testing.T, key, tenant string) *Store {
	t.Helper()
	s, err := Open(t.Context(), Config{Addr: e.addr, Insecure: true, Key: key, Tenant: tenant}, "", slog.Default())
	require.NoError(t, err)
	t.Cleanup(func() { s.Close() })

	return s
}

// stdoutOf runs a roster command and answers what it printed, which is how its
// keys are handed out.
func stdoutOf(t *testing.T, k *xli.Command, args ...string) string {
	t.Helper()
	x := require.New(t)

	r, w, err := os.Pipe()
	x.NoError(err)
	was := os.Stdout
	os.Stdout = w
	err = k.Run(t.Context(), args)
	os.Stdout = was
	x.NoError(w.Close())

	b, e := io.ReadAll(r)
	x.NoError(e)
	x.NoError(err, "%s: %s", strings.Join(args, " "), b)

	return strings.TrimSpace(string(b))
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
	invalidate, suspend func() error
}

func bothRosters(t *testing.T) []rosterUnder {
	t.Helper()
	ctx := t.Context()

	em := embeddedStore(t)
	_, kim, secret, err := em.MakeTenant(ctx, "", "kim", "Kim")
	require.NoError(t, err)
	inProcess := func() rstr.HolderRef_builder { return rstr.HolderRef_builder{Id: kim.Id.Bytes()} }

	e := newExternal(t)
	op, as := e.overTheWire(t)
	theirs := rstr.HolderRef_builder{Id: e.kim.Bytes()}.Build()

	return []rosterUnder{
		{
			name: "in this process", s: em, person: kim.Id, login: "kim", pass: secret, makes: true,
			invalidate: func() error {
				_, err := em.em.rs.Ungated.Holder().Invalidate(ctx, rstr.HolderInvalidateRequest_builder{Ref: inProcess().Build()}.Build())
				return err
			},
			suspend: func() error {
				_, err := em.em.rs.Ungated.Holder().Disable(ctx, rstr.HolderDisableRequest_builder{Ref: inProcess().Build()}.Build())
				return err
			},
		},
		{
			name: "of its own", s: e.open(t, e.key, "acme"), person: e.kim, login: "kim", pass: pw, makes: false,
			invalidate: func() error {
				_, err := op.Invalidate(as, rstr.HolderInvalidateRequest_builder{Ref: theirs}.Build())
				return err
			},
			suspend: func() error {
				_, err := op.Disable(as, rstr.HolderDisableRequest_builder{Ref: theirs}.Build())
				return err
			},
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
			x.NoError(r.invalidate())
			s.Recheck(r.person)
			x.ErrorIs(s.Held(ctx, r.person, began), ErrRefused, "a session from before")
			after := time.Now().Add(time.Second)
			x.NoError(s.Held(ctx, r.person, after), "and one that began after it")

			// Suspended, and nobody told: believed as roster last said for
			// HeldTtl, and refused once that is over.
			x.NoError(r.suspend())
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
		grpc.WithTransportCredentials(insecure.NewCredentials()),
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
	target := s.cfg.Addr
	if s.em != nil {
		target = "passthrough:///roster"
		opts = append(opts, grpc.WithContextDialer(func(ctx context.Context, _ string) (net.Conn, error) { return s.em.lis.DialContext(ctx) }))
	}
	conn, err := grpc.NewClient(target, opts...)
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
	x.Equal(Tenant{Id: e.acme, Alias: "acme", Name: "ACME"}, d, "the key's own")

	p, err := s.Verify(ctx, "kim", pw)
	x.NoError(err)
	x.Equal(e.kim, p.Id)
	x.Equal(e.acme, p.Tenant)
	x.Equal("acme", p.TenantAlias)
	_, err = s.Verify(ctx, "kim", "not it")
	x.ErrorIs(err, ErrRefused)

	p, err = s.ById(ctx, e.kim.String())
	x.NoError(err)
	x.Equal("kim", p.Alias)
	st, err := s.StandingOf(ctx, e.kim)
	x.NoError(err)
	x.True(st.Good(time.Now()))

	_, _, _, err = s.MakeTenant(ctx, "", "lee", "Lee")
	x.ErrorIs(err, ErrExternal)
	_, err = s.EnsureTenant(ctx, d)
	x.ErrorIs(err, ErrExternal)
	_, err = s.AddPerson(ctx, "lee", "Lee", pdid.Nil)
	x.ErrorIs(err, ErrExternal)
	_, err = s.IssuePassword(ctx, e.kim)
	x.ErrorIs(err, ErrExternal)

	t.Run("a tenant named is held to the key's", func(t *testing.T) {
		x := require.New(t)

		p, err := e.open(t, e.key, "acme").Verify(ctx, "kim", pw)
		x.NoError(err)
		x.Equal(e.kim, p.Id)
		_, err = e.open(t, e.key, "beta").Verify(ctx, "kim", pw)
		x.ErrorContains(err, "auth.roster.tenant")
	})

	t.Run("and only a tenant's own key is a way in", func(t *testing.T) {
		x := require.New(t)

		for _, key := range []string{"", "something", "rk_a-deployment-key"} {
			_, err := Open(ctx, Config{Addr: e.addr, Insecure: true, Key: key}, "", slog.Default())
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

	res, err := e.s.Ungated.Credential().Enrol(ctx, rstr.CredentialEnrolRequest_builder{
		Holder: rstr.HolderRef_builder{Id: e.kim.Bytes()}.Build(),
		Kind:   vouch.KindTotp,
		Issuer: "roster",
	}.Build())
	x.NoError(err)
	seed, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(res.GetSeed())
	x.NoError(err)
	// Confirmed the way an enrolment is: one code verified against it. A
	// code alone signs nobody in, so roster says it was satisfied, and not
	// ok.
	ok, err := vouch.New(e.s.Ungated, e.s.Ungated, vouch.WithKeys(e.s.Keyring)).Verify(ctx, rstr.VouchVerifyRequest_builder{
		Who:    rstr.VouchWho_builder{Id: e.kim.Bytes()}.Build(),
		Kind:   vouch.KindTotp,
		Secret: []byte(vouch.CodeAt(seed, time.Now().Unix()/30)),
	}.Build())
	x.NoError(err)
	x.Equal([]string{vouch.KindTotp}, ok.GetSatisfied())

	s := e.open(t, e.key, "")
	_, err = s.Verify(ctx, "kim", pw)
	x.ErrorIs(err, ErrSecondFactor)
	_, err = s.Verify(ctx, "kim", "not it")
	x.ErrorIs(err, ErrRefused, "a wrong password is not told there is more to prove")
}

// TestAPasswordAloneIsNoSignInWhereTheTenantAsksASecondFactor: a tenant at
// roster asks a second factor of everybody (`config.second_factor`), and
// somebody who keeps none proves half of a sign-in with a right password, as
// somebody who keeps one does: the rest is setting one up, on roster's own
// pages.
func TestAPasswordAloneIsNoSignInWhereTheTenantAsksASecondFactor(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	e := newExternal(t)
	s := e.open(t, e.key, "")
	_, err := s.Verify(ctx, "kim", pw)
	x.NoError(err)

	_, err = e.s.Ungated.Tenant().Patch(ctx, rstr.TenantPatchRequest_builder{
		Ref:              rstr.TenantRef_builder{Id: e.acme.Bytes()}.Build(),
		Config:           rstr.TenantConfig_builder{SecondFactor: true}.Build(),
		DateUpdatedForce: z.Ptr(true),
	}.Build())
	x.NoError(err)

	_, err = s.Verify(ctx, "kim", pw)
	x.ErrorIs(err, ErrSecondFactor)
	_, err = s.Verify(ctx, "kim", "not it")
	x.ErrorIs(err, ErrRefused)
}

// operator is roster's operator over the wire: what publishes to roster's
// stream is the interceptor on its served stack, and a call made through
// roster's server in this process writes the row and tells nobody.
func (e *external) overTheWire(t *testing.T) (rstr.HolderServiceClient, context.Context) {
	t.Helper()
	return rstr.NewHolderServiceClient(e.wire(t)), auth.BearerProvider(e.operator).Provide(t.Context())
}

func (e *external) wire(t *testing.T) *grpc.ClientConn {
	t.Helper()
	conn, err := grpc.NewClient(e.addr, grpc.WithTransportCredentials(insecure.NewCredentials()))
	require.NoError(t, err)
	t.Cleanup(func() { conn.Close() })
	return conn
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
	ref := rstr.HolderRef_builder{Id: e.kim.Bytes()}.Build()

	v := heard(t, got, e.kim, func() error {
		_, err := op.Invalidate(as, rstr.HolderInvalidateRequest_builder{Ref: ref}.Build())
		return err
	}, func(v Standing) bool { return !v.Invalidated.IsZero() })
	x.Equal(e.acme, v.Tenant)
	x.True(v.Disabled.IsZero())
	x.True(v.Erased.IsZero())

	// Once it has been heard, once is enough.
	v = heard(t, got, e.kim, func() error {
		_, err := op.Disable(as, rstr.HolderDisableRequest_builder{Ref: ref}.Build())
		if status.Code(err) == codes.FailedPrecondition {
			return nil
		}
		return err
	}, func(v Standing) bool { return !v.Disabled.IsZero() })
	x.False(v.Good(time.Now()))

	v = heard(t, got, e.kim, func() error {
		_, err := op.Erase(as, ref)
		if status.Code(err) == codes.NotFound {
			return nil
		}
		return err
	}, func(v Standing) bool { return !v.Erased.IsZero() })
	x.Equal(e.acme, v.Tenant)
}

// TestAnAccountPageIsAnExternalRostersOwn: the page where somebody manages
// how they sign in, and the console where the tenant's administrators manage
// its members, are roster's, at its front door; the roster in this process
// has neither to name.
func TestAnAccountPageIsAnExternalRostersOwn(t *testing.T) {
	x := require.New(t)
	e := newExternal(t)
	s, err := Open(t.Context(), Config{Addr: e.addr, Insecure: true, Key: e.key, AccountUrl: "https://id.example/", ConsoleUrl: "https://id.example/console"}, "", slog.Default())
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
	x := require.New(t)
	s := embeddedStore(t)

	x.NotNil(s.em)
	x.NotNil(s.em.rs.Auth, "served with what a roster falls back on, and its warning")
}

// TestTheRostersCaIsAValue: `auth.roster.ca` is the PEM, or `${file:…}`, as
// payday's `tls.ca` is; one with no certificate in it is refused as the store
// opens, by its key. On the roster in this process it is refused as any of an
// external roster's keys is.
func TestTheRostersCaIsAValue(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()

	var pem ref.String
	x.NoError(pem.UnmarshalText([]byte("no certificate")))
	_, err := Open(ctx, Config{Addr: "127.0.0.1:1", Key: "rt_nobody", Ca: pem}, "", nil)
	x.ErrorContains(err, "auth.roster.ca: no certificate in it")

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
// They are not left made without one, which a run after would take for
// brought in already and pass them by.
func TestSomebodyTakenUpIsNotLeftWithNoWayInByWhoAskedHavingGone(t *testing.T) {
	x := require.New(t)
	ctx := t.Context()
	s := embeddedStore(t)
	_, _, _, err := s.MakeTenant(ctx, "", "kim", "Kim")
	x.NoError(err)

	lee := Adoptee{Id: pdid.New(pd.HolderDomain), Alias: "lee", Name: "Lee"}
	cctx, leave := context.WithCancel(ctx)
	defer leave()
	gone := false
	atEachWrite(s.em.rs.Ent.Credential.Use, func() {
		if !gone {
			gone = true
			leave()
		}
	})
	_, err = s.Adopt(cctx, []Adoptee{lee}, "")
	x.Error(err)
	x.True(gone, "it ended at the password: %v", err)
	_, err = s.ById(ctx, lee.Id.String())
	x.ErrorIs(err, ErrNoPerson)

	made, err := s.Adopt(ctx, []Adoptee{lee}, "")
	x.NoError(err)
	p, err := s.Verify(ctx, "lee", made.Passwords["lee"])
	x.NoError(err)
	x.Equal(lee.Id, p.Id)
}

// atEachWrite has `f` run as each write of a kind begins, given the kind's
// `Use`: an ent hook, which is made for the write it is of, over types of
// roster's that only roster can name.
func atEachWrite[H ~func(M) M, M any](use func(...H), f func()) {
	use(func(next M) M {
		f()
		return next
	})
}
