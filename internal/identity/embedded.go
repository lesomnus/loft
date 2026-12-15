package identity

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/lesomnus/z"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/grpc/test/bufconn"
	"google.golang.org/protobuf/types/known/timestamppb"

	"github.com/lesomnus/payday/auth"
	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdid"
	rostercli "github.com/lesomnus/roster/cli"
	rostercmd "github.com/lesomnus/roster/cmd"
	"github.com/lesomnus/roster/rstr"
	rostercore "github.com/lesomnus/roster/server/core"
	"github.com/lesomnus/roster/server/forget"

	"github.com/lesomnus/loft/internal/refusal"
)

// embedded is roster in this process: its server on an in-process listener
// nothing outside can dial, which is why it may believe what a caller says it
// is (payday's Plain), and the deployment's own door to it -- the server the
// wall was never installed on -- for the rows a deployment writes about itself
// and its people.
type embedded struct {
	rs  *rostercmd.Server
	cfg rostercmd.Config
	g   *grpc.Server
	lis *bufconn.Listener
	log *slog.Logger
}

// DbFile is the embedded roster's database, beside Loft's own.
const DbFile = "roster.db"

// unframed is a context for the deployment's own door at the embedded roster.
// What the deployment does through that door is nobody's request, so nothing
// of the request it is done for comes along but its deadline.
//
// Not the frame: roster's own code -- its seeding, its install, the services
// it writes with -- reads one without passing through a gate, and would take
// Loft's actor for one of its own (an administrator issuing somebody a
// password would be refused as asking for their own).
//
// And not the rest of the request's values either, which `frame.Without`
// keeps: payday carries more than the frame per call, and roster's stacks
// read it as theirs. The access record's call is one -- roster's recorder
// would note its own writes on Loft's call, under the same identifiers a
// member has in both (D85), and the reads of theirs Loft's record says
// would go unsaid.
func unframed(ctx context.Context) (context.Context, context.CancelFunc) {
	if d, ok := ctx.Deadline(); ok {
		return context.WithDeadline(context.Background(), d)
	}

	return context.WithCancel(context.Background())
}

func openEmbedded(ctx context.Context, cfg Config, stateDir string, log *slog.Logger) (*embedded, error) {
	rc := rostercmd.Config{Db: cfg.Db}
	if rc.Db.Driver == "" {
		if stateDir == "" {
			return nil, errors.New("auth.roster.db: the roster in this process needs a database, and there is no directory to put one in")
		}
		if err := os.MkdirAll(stateDir, 0o700); err != nil {
			return nil, err
		}
		rc.Db.Driver = "sqlite3"
		rc.Db.Dsn = "file:" + filepath.Join(stateDir, DbFile) + "?_pragma=foreign_keys(1)&_pragma=journal_mode(wal)&_pragma=busy_timeout(10000)"
	}
	// Nothing watches roster's rows from here, and a broker would be the wrong
	// one for a second app on the same database anyway.
	rc.Watch.Broker = config.BrokerNone
	rs, err := rostercmd.Build(ctx, rc)
	if err != nil {
		return nil, fmt.Errorf("embedded roster: %w", err)
	}
	if err := rostercli.Migrate(ctx, rs); err != nil {
		rs.Close()
		return nil, fmt.Errorf("embedded roster: %w", err)
	}
	// It is served on bufconn, so nothing outside this process reaches it, and
	// it believes its callers as a roster with no control plane does. Said so
	// as that rather than with Plain's warning, which is about a port anybody
	// might dial and read as a hole in Loft (loft#56).
	rs.Auth = auth.PlainInProcess()
	g, err := rs.Grpc(ctx, rc)
	if err != nil {
		rs.Close()
		return nil, fmt.Errorf("embedded roster: %w", err)
	}
	log.Info("identity: roster in this process, on its own database; reachable from this process only", "db", rc.Db.Driver)
	e := &embedded{rs: rs, cfg: rc, g: g, lis: bufconn.Listen(1 << 20), log: log}
	// Served from here on, so that whoever opened the store can call it --
	// `loft init` does, before anything runs. What Run adds is roster's own
	// housekeeping.
	go func() {
		if err := g.Serve(e.lis); err != nil && !errors.Is(err, grpc.ErrServerStopped) {
			log.Error("identity: the embedded roster stopped", slog.Any("err", err))
		}
	}()

	return e, nil
}

// spinners is roster's housekeeping, and only that: the server it keeps
// house for is served from [openEmbedded] until [embedded.Close], whatever
// becomes of a loop -- stopping it with one left the process with no roster
// to ask until it was restarted.
func (e *embedded) spinners() []any { return e.rs.Spin }

func (e *embedded) Close() error {
	e.g.Stop()

	return e.rs.Close()
}

// agent installs Loft in a tenant as an app, through the deployment's own
// door, as `roster app install` does it at an external roster (roster's
// `cli.InstallApp`), with the same lists: the `loft` holder; `loft-app`, a
// role of roster's naming [AllowMethods], bound to it; `loft-everything`, a
// role of Loft's naming [LoftMethods], bound to it, which is what lets Loft's
// own roles be written and bound there; and roster's `app-administrator`
// bound for Loft, which is how Loft writes, widens and binds them. Nobody is
// named to administer it: Loft binds its own roles here, and there are no
// screens to do it by. There is no control plane here, so no nomination and
// no key: Loft is answered as the holder by the plain header on a listener
// nothing else reaches.
//
// Installing again leaves `loft-app` as the tenant has it, so what this build
// asks and the role does not name yet is added to it here, as the process
// first asks as Loft in the tenant. It refuses a tenant that is not there
// rather than making one, since a tenant is a customer.
func (e *embedded) agent(ctx context.Context, tenant string) error {
	ctx, cancel := unframed(ctx)
	defer cancel()
	own := e.rs.Ungated
	t, err := own.Tenant().Get(ctx, rstr.TenantGetRequest_builder{Ref: rstr.TenantRef_builder{Alias: z.Ptr(tenant)}.Build()}.Build())
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return fmt.Errorf("%w: %s", ErrNoTenant, tenant)
		}

		return err
	}
	said, err := rostercli.InstallApp(ctx, e.rs, rostercli.AppInstall{
		Name:   Agent,
		Tenant: tenant,
		Allow:  AllowMethods,
		Serves: []string{LoftMethods},
	})
	if err != nil {
		return fmt.Errorf("installing Loft in %s: %w", tenant, err)
	}
	e.log.DebugContext(ctx, "identity: Loft is an app of the tenant", "tenant", tenant, "said", strings.Join(said, " "))

	r, err := own.Role().Get(ctx, rstr.RoleGetRequest_builder{
		Ref: rstr.RoleRef_builder{Slug: rstr.RoleRefBySlug_builder{
			Alias:  z.Ptr(rostercli.AppRole(Agent)),
			Tenant: rstr.TenantRef_builder{Id: t.GetId()}.Build(),
		}.Build()}.Build(),
	}.Build())
	if err != nil {
		return fmt.Errorf("role %s: %w", rostercli.AppRole(Agent), err)
	}
	if missing := slices.DeleteFunc(slices.Clone(AllowMethods), func(m string) bool { return slices.Contains(r.GetMethods(), m) }); len(missing) > 0 {
		if _, err := own.Role().Patch(ctx, rstr.RolePatchRequest_builder{
			Ref:              rstr.RoleRef_builder{Id: r.GetId()}.Build(),
			Methods:          append(slices.Clone(r.GetMethods()), missing...),
			DateUpdatedForce: z.Ptr(true),
		}.Build()); err != nil {
			return fmt.Errorf("role %s: %w", rostercli.AppRole(Agent), err)
		}
	}

	return nil
}

// MakeTenant makes the tenant at the embedded roster -- called `name`, or by
// its alias when that is empty -- with its first person, by the login `login`
// and called `person` (their login when that is empty), bound to the role that
// administers it there and given a password shown once: what `loft init` does
// on a deployment that has none. An external roster refuses: its operator
// makes the tenant.
func (s *Store) MakeTenant(ctx context.Context, name, login, person string) (Tenant, Person, string, error) {
	if s.em == nil {
		return Tenant{}, Person{}, "", ErrExternal
	}
	alias, err := s.tenantAlias(ctx)
	if err != nil {
		return Tenant{}, Person{}, "", err
	}
	uctx, cancel := unframed(ctx)
	defer cancel()
	seeded, err := rostercmd.Seed(uctx, s.em.rs, rostercmd.Seeding{Tenant: alias, Holder: login})
	if err != nil {
		return Tenant{}, Person{}, "", err
	}
	if name != "" && name != alias {
		if _, err := s.em.rs.Ungated.Tenant().Patch(uctx, rstr.TenantPatchRequest_builder{
			Ref:              rstr.TenantRef_builder{Alias: z.Ptr(alias)}.Build(),
			Name:             z.Ptr(name),
			DateUpdatedForce: z.Ptr(true),
		}.Build()); err != nil {
			return Tenant{}, Person{}, "", err
		}
	}
	// A seeding names nobody. Their name is what the workspace calls them,
	// and one with none goes by their login there.
	if _, err := s.em.rs.Ungated.Holder().Patch(uctx, rstr.HolderPatchRequest_builder{
		Ref:              rstr.HolderRef_builder{Id: seeded.Holder.Bytes()}.Build(),
		Name:             z.Ptr(cmp.Or(person, login)),
		DateUpdatedForce: z.Ptr(true),
	}.Build()); err != nil {
		return Tenant{}, Person{}, "", err
	}
	secret, err := s.issue(uctx, seeded.Holder)
	if err != nil {
		return Tenant{}, Person{}, "", err
	}
	p, err := s.lookupOwn(uctx, seeded.Holder)
	if err != nil {
		return Tenant{}, Person{}, "", err
	}
	t, err := s.Tenant(ctx)
	if err != nil {
		return Tenant{}, Person{}, "", err
	}

	return t, p, secret, nil
}

// EnsureTenant is the tenant this deployment serves at the embedded roster,
// made with nobody in it but the administrator roster makes every tenant with
// when it is not there: by the identifier and name of the workspace here
// (D85), as a workspace restored from another deployment's export has them --
// what giving its members a way in starts from (`loft identity link`) -- and
// at the address the deployment serves (`auth.roster.tenant`), which is the
// workspace's from then (D86). One there already with another identifier is
// refused.
func (s *Store) EnsureTenant(ctx context.Context, want Tenant) (Tenant, error) {
	if s.em == nil {
		return Tenant{}, ErrExternal
	}
	alias, err := s.tenantAlias(ctx)
	if err != nil {
		return Tenant{}, err
	}
	t, err := s.Tenant(ctx)
	switch {
	case err == nil && t.Id != want.Id:
		return Tenant{}, refusal.Errorf(codes.FailedPrecondition, "@%s at roster is %s, and the workspace here is %s", alias, t.Id, want.Id)
	case !errors.Is(err, ErrNoTenant):
		return t, err
	}
	uctx, cancel := unframed(ctx)
	defer cancel()
	if _, err := s.em.rs.Ungated.Tenant().Add(uctx, rstr.TenantAddRequest_builder{
		Id: want.Id.Bytes(), Alias: alias, Name: cmp.Or(want.Name, alias),
	}.Build()); err != nil {
		return Tenant{}, fmt.Errorf("tenant @%s: %w", alias, err)
	}

	return s.Tenant(ctx)
}

// AddPerson makes somebody in the tenant of the embedded roster, with no way
// to sign in yet: IssuePassword or SetPassword gives them one. `id` is the
// identifier they are given, and the nil one mints a fresh one.
func (s *Store) AddPerson(ctx context.Context, alias, name string, id pdid.Id) (Person, error) {
	if s.em == nil {
		return Person{}, ErrExternal
	}
	d, err := s.Tenant(ctx)
	if err != nil {
		return Person{}, err
	}
	ctx, cancel := unframed(ctx)
	defer cancel()
	req := rstr.HolderAddRequest_builder{
		Tenant: rstr.TenantRef_builder{Id: d.Id.Bytes()}.Build(),
		Alias:  alias,
		Name:   name,
	}
	if id != pdid.Nil {
		req.Id = id.Bytes()
	}
	v, err := s.em.rs.Ungated.Holder().Add(ctx, req.Build())
	if err != nil {
		return Person{}, err
	}
	made, err := pdid.From(v.GetId())
	if err != nil {
		return Person{}, err
	}

	return s.lookupOwn(ctx, made)
}

// AddAddress puts an address on somebody at the embedded roster, checked or
// not, as the deployment says: what a deployment that runs roster here knows
// of its people, which no link was sent to prove.
func (s *Store) AddAddress(ctx context.Context, holder pdid.Id, address string, verified bool) error {
	if s.em == nil {
		return ErrExternal
	}
	ctx, cancel := unframed(ctx)
	defer cancel()
	v, err := s.em.rs.Ungated.Email().Add(ctx, rstr.EmailAddRequest_builder{
		Holder:  rstr.HolderRef_builder{Id: holder.Bytes()}.Build(),
		Address: strings.ToLower(strings.TrimSpace(address)),
	}.Build())
	if err != nil || !verified {
		return err
	}
	_, err = s.em.rs.Ungated.Email().Patch(ctx, rstr.EmailPatchRequest_builder{
		Ref:          rstr.EmailRef_builder{Id: v.GetId()}.Build(),
		DateVerified: timestamppb.Now(),
		DateUpdated:  v.GetDateUpdated(),
	}.Build())
	return err
}

// IssuePassword gives a person of the embedded roster a fresh password, shown
// once, replacing whatever they had -- and so ending whatever they were signed
// in to. At an external one the tenant's administrator does it there.
func (s *Store) IssuePassword(ctx context.Context, holder pdid.Id) (string, error) {
	if s.em == nil {
		return "", ErrExternal
	}
	ctx, cancel := unframed(ctx)
	defer cancel()

	return s.issue(ctx, holder)
}

func (s *Store) issue(ctx context.Context, holder pdid.Id) (string, error) {
	res, err := s.em.rs.Ungated.Credential().Issue(ctx, rstr.CredentialIssueRequest_builder{
		Holder: rstr.HolderRef_builder{Id: holder.Bytes()}.Build(), Kind: "password",
	}.Build())
	if err != nil {
		return "", err
	}

	return res.GetSecret(), nil
}

// SetPassword writes a person's password to the one given, at the embedded
// roster, as the deployment: for a person changing their own, once Loft has
// checked the one they have, and for the tests.
func (s *Store) SetPassword(ctx context.Context, holder pdid.Id, password string) error {
	if s.em == nil {
		return ErrExternal
	}
	ctx, cancel := unframed(ctx)
	defer cancel()
	_, err := s.em.rs.Ungated.Credential().Set(ctx, rstr.CredentialSetRequest_builder{
		Holder: rstr.HolderRef_builder{Id: holder.Bytes()}.Build(), Kind: "password", Secret: []byte(password),
	}.Build())

	return err
}

// Disable stops a person of the embedded roster signing in, and leaves them
// there; Enable is the other way.
func (s *Store) Disable(ctx context.Context, holder pdid.Id) error {
	if s.em == nil {
		return ErrExternal
	}
	ctx, cancel := unframed(ctx)
	defer cancel()
	_, err := s.em.rs.Ungated.Holder().Disable(ctx, rstr.HolderDisableRequest_builder{Ref: rstr.HolderRef_builder{Id: holder.Bytes()}.Build()}.Build())
	s.Recheck(holder)

	return err
}

func (s *Store) Enable(ctx context.Context, holder pdid.Id) error {
	if s.em == nil {
		return ErrExternal
	}
	ctx, cancel := unframed(ctx)
	defer cancel()
	_, err := s.em.rs.Ungated.Holder().Enable(ctx, rstr.HolderEnableRequest_builder{Ref: rstr.HolderRef_builder{Id: holder.Bytes()}.Build()}.Build())
	s.Recheck(holder)

	return err
}

// Invalidate voids everything a person of the embedded roster was issued
// before now: signing them out everywhere.
func (s *Store) Invalidate(ctx context.Context, holder pdid.Id) error {
	if s.em == nil {
		return ErrExternal
	}
	ctx, cancel := unframed(ctx)
	defer cancel()
	_, err := s.em.rs.Ungated.Holder().Invalidate(ctx, rstr.HolderInvalidateRequest_builder{Ref: rstr.HolderRef_builder{Id: holder.Bytes()}.Build()}.Build())
	s.Recheck(holder)

	return err
}

// ForgetPerson destroys what the embedded roster holds about a person -- their
// addresses, their password, their sessions there and the trail's copies of
// them -- and leaves their row an identifier naming nobody, which frees their
// alias (roster's `forget`). It is done at once: the grace roster gives an
// erase is for undoing it, which Loft does not offer, and a grace with nothing
// to undo is only a delay. At an external roster the person is the tenant's,
// and Loft leaves them.
func (s *Store) ForgetPerson(ctx context.Context, holder pdid.Id) error {
	if s.em == nil {
		return ErrExternal
	}
	ctx, cancel := unframed(ctx)
	defer cancel()
	_, err := s.em.rs.Ungated.Holder().Get(ctx, rstr.HolderGetRequest_builder{Ref: rstr.HolderRef_builder{Id: holder.Bytes()}.Build()}.Build())
	switch {
	case err == nil:
	case status.Code(err) == codes.NotFound:
		// A read leaves out somebody erased, who still has everything a
		// forgetting takes.
		erased, err := s.em.erased(ctx)
		if err != nil {
			return err
		}
		if _, ok := erased[holder]; !ok {
			// Nobody, or forgotten already.
			return nil
		}
	default:
		return err
	}
	p, err := s.em.cfg.Audit.Policy()
	if err != nil {
		return err
	}
	// What roster's trail keeps of each kind, for the removals a forgetting
	// puts on it as the act it is (roster's `forget.Forget`, payday#115).
	cs, err := s.em.cfg.Audit.Contents()
	if err != nil {
		return err
	}
	// And the stream, which a forgetting puts the person on itself, in its
	// transaction (roster#214): the build's own queue, which is nil here,
	// since nothing watches roster's rows from this process (`watch.broker:
	// none`, above) and a row queued would be one nothing drains. And the
	// files of their picture, in the store the embedded roster keeps them in
	// -- its own database (roster#692) -- erased once their row is blank.
	_, err = forget.Forget(ctx, s.em.rs.Ent, s.em.rs.Assets, holder, p, cs, s.em.rs.Queue)
	s.Recheck(holder)

	return err
}

// erased is everybody erased here and not forgotten, by the tenant they are
// in: what the servers' reads leave out.
func (e *embedded) erased(ctx context.Context) (map[pdid.Id]pdid.Id, error) {
	ids, err := forget.Due(ctx, e.rs.Ent, time.Now().Add(time.Hour))
	if err != nil {
		return nil, err
	}
	out := make(map[pdid.Id]pdid.Id, len(ids))
	for _, id := range ids {
		v, err := e.rs.Ent.Holder.Get(ctx, id.Uuid())
		if err != nil {
			return nil, err
		}
		out[id] = pdid.Id(v.TenantId)
	}

	return out, nil
}

// Adoptee is a person [Store.Adopt] writes into the embedded roster, as Loft
// has them.
type Adoptee struct {
	Id    pdid.Id
	Alias string
	Name  string
}

// Adopted is what [Store.Adopt] did: the passwords of the people it made, by
// alias, and the people it could not make, by identifier, because roster
// erased somebody by it -- and forgot them, or will once its grace is over --
// and makes nobody else under it.
type Adopted struct {
	Passwords map[string]string
	Erased    []pdid.Id
}

// Adopt writes members roster does not have into the tenant of the embedded
// roster, with the identifiers they already have, and issues each of them a
// password -- `password`, or one made up for each when it is empty: the
// members of a workspace restored from an export of another deployment's
// (design 9.10, `loft identity link`). Somebody roster has already is left
// alone, so it can be run again; somebody it erased is said
// ([Adopted.Erased]) and made nobody. The tenant has to be there
// ([Store.EnsureTenant]).
func (s *Store) Adopt(ctx context.Context, people []Adoptee, password string) (Adopted, error) {
	out := Adopted{Passwords: map[string]string{}}
	if s.em == nil {
		return out, ErrExternal
	}
	d, err := s.Tenant(ctx)
	if err != nil {
		return out, err
	}
	alias := d.Alias
	ctx, cancel := unframed(ctx)
	defer cancel()
	own := s.em.rs.Ungated
	tref := rstr.TenantRef_builder{Id: d.Id.Bytes()}.Build()

	for _, p := range people {
		if p.Alias == Agent {
			return out, refusal.Errorf(codes.FailedPrecondition, "@%s/%s: the name Loft acts by at roster; nobody else can have it there", alias, p.Alias)
		}
		if _, err := own.Holder().Get(ctx, rstr.HolderGetRequest_builder{Ref: rstr.HolderRef_builder{Id: p.Id.Bytes()}.Build()}.Build()); err == nil {
			continue
		} else if status.Code(err) != codes.NotFound {
			return out, err
		}
		// A read leaves out somebody erased, whose row stays -- an
		// identifier naming nobody, once forgotten -- and is nobody to make
		// again.
		if _, err := s.em.rs.Ent.Holder.Get(ctx, p.Id.Uuid()); err == nil {
			out.Erased = append(out.Erased, p.Id)
			continue
		}
		v, err := own.Holder().Get(ctx, rstr.HolderGetRequest_builder{
			Ref: rstr.HolderRef_builder{Slug: rstr.HolderRefBySlug_builder{Alias: z.Ptr(p.Alias), Tenant: tref}.Build()}.Build(),
		}.Build())
		switch {
		case err == nil && p.Alias == rostercore.Administers:
			// The one roster makes every tenant with, so that somebody can
			// administer it, and gives no way to sign in: here, the person
			// of that name is who it was for.
			id, err := pdid.From(v.GetId())
			if err != nil {
				return out, err
			}
			if err := s.ForgetPerson(ctx, id); err != nil {
				return out, fmt.Errorf("@%s/%s: %w", alias, p.Alias, err)
			}
		case err == nil:
			return out, refusal.Errorf(codes.AlreadyExists, "@%s/%s: somebody else at roster already", alias, p.Alias)
		case status.Code(err) != codes.NotFound:
			return out, err
		}
		if _, err := own.Holder().Add(ctx, rstr.HolderAddRequest_builder{Id: p.Id.Bytes(), Tenant: tref, Alias: p.Alias, Name: p.Name}.Build()); err != nil {
			return out, fmt.Errorf("@%s/%s: %w", alias, p.Alias, err)
		}
		secret := password
		if secret == "" {
			secret, err = s.issue(ctx, p.Id)
		} else {
			_, err = own.Credential().Set(ctx, rstr.CredentialSetRequest_builder{
				Holder: rstr.HolderRef_builder{Id: p.Id.Bytes()}.Build(), Kind: "password", Secret: []byte(secret),
			}.Build())
		}
		if err != nil {
			// Not left made with no way in: a run after this one would take
			// them for brought in already, and pass them by.
			if e := s.em.rs.Ent.Holder.DeleteOneId(p.Id.Uuid()).Exec(ctx); e != nil {
				err = fmt.Errorf("%w (and they are at roster with no password: %v)", err, e)
			}
			return out, fmt.Errorf("@%s/%s: %w", alias, p.Alias, err)
		}
		out.Passwords[p.Alias] = secret
	}

	return out, nil
}

func (s *Store) lookupOwn(ctx context.Context, holder pdid.Id) (Person, error) {
	v, err := s.em.rs.Ungated.Holder().Get(ctx, rstr.HolderGetRequest_builder{
		Ref:    rstr.HolderRef_builder{Id: holder.Bytes()}.Build(),
		Select: rstr.HolderSelect_builder{All: z.Ptr(true), Tenant: rstr.TenantSelect_builder{All: z.Ptr(true)}.Build()}.Build(),
	}.Build())
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return Person{}, ErrNoPerson
		}

		return Person{}, err
	}

	return personOf(v)
}
