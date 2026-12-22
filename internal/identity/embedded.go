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

	"github.com/lesomnus/z"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"

	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/frame"
	"github.com/lesomnus/payday/pdid"
	rosterembedded "github.com/lesomnus/roster/embedded"
	"github.com/lesomnus/roster/rstr"

	"github.com/lesomnus/loft/internal/refusal"
)

// embedded is the roster in this process, which is roster's `embedded`: served
// on an in-memory listener nothing outside can dial, which is why it may
// believe what a caller says it is, with the deployment's own door beside it
// -- the server the wall was never installed on -- for the rows a deployment
// writes about itself and its people.
//
// What the deployment does through that door is nobody's request, so it is
// asked with `frame.Without`: with nothing of the call it is done for but how
// long that lasts, and its logger and trace. A frame the app's chain made
// roster's stacks tell apart themselves, and one Loft builds by hand for the
// deployment's own work (`operator.Frame`) they cannot: it names no app, and
// is read as roster's own -- an operator, whom roster has never heard of,
// writing at roster. What roster's package does in more than one call
// ([rosterembedded.Roster.Seed], `Install`, `Forget`) takes it off itself.
type embedded struct {
	r *rosterembedded.Roster
	// own is that door, `r.Own()`.
	own rstr.Server
	log *slog.Logger
}

// DbFile is the embedded roster's database, beside Loft's own.
const DbFile = "roster.db"

func openEmbedded(ctx context.Context, cfg Config, stateDir string, log *slog.Logger) (*embedded, error) {
	db := cfg.Db
	if db.Driver == "" {
		if stateDir == "" {
			return nil, errors.New("auth.roster.db: the roster in this process needs a database, and there is no directory to put one in")
		}
		if err := os.MkdirAll(stateDir, 0o700); err != nil {
			return nil, err
		}
		db.Driver = "sqlite3"
		db.Dsn = "file:" + filepath.Join(stateDir, DbFile) + "?_pragma=foreign_keys(1)&_pragma=journal_mode(wal)&_pragma=busy_timeout(10000)"
	}
	// Brought into this build's shape as it opens, always, whatever
	// `auth.roster.db` says: it is Loft's own to keep, and nobody runs roster's
	// commands on it.
	db.Migrate = true
	r, err := rosterembedded.Open(ctx, rosterembedded.Config{
		Db: db,
		// Nothing watches roster's rows from here, and a broker would be the
		// wrong one for a second app on the same database anyway: what Loft
		// changes there it asks again itself ([Store.Recheck]).
		Watch: config.WatchConfig{Broker: config.BrokerNone},
	})
	if err != nil {
		return nil, fmt.Errorf("embedded roster: %w", err)
	}
	log.Info("identity: roster in this process, on its own database; reachable from this process only", "db", db.Driver)

	return &embedded{r: r, own: r.Own(), log: log}, nil
}

// agentRole is roster's role for what Loft may ask it, as `roster app install`
// names one: the app's name, and `-app` (roster's `docs/apps.md`).
const agentRole = Agent + "-app"

// agent installs Loft in a tenant as an app, through the deployment's own
// door, as `roster app install` does it at an external roster (roster's
// `embedded.Roster.Install`), with the same lists: the `loft` holder; `loft-app`, a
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
	ctx = frame.Without(ctx)
	t, err := e.own.Tenant().Get(ctx, rstr.TenantGetRequest_builder{Ref: rstr.TenantRef_builder{Alias: z.Ptr(tenant)}.Build()}.Build())
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return fmt.Errorf("%w: %s", ErrNoTenant, tenant)
		}

		return err
	}
	said, err := e.r.Install(ctx, rosterembedded.App{
		Name:   Agent,
		Tenant: tenant,
		Allow:  AllowMethods,
		Serves: []string{LoftMethods},
	})
	if err != nil {
		return fmt.Errorf("installing Loft in %s: %w", tenant, err)
	}
	e.log.DebugContext(ctx, "identity: Loft is an app of the tenant", "tenant", tenant, "said", strings.Join(said, " "))

	r, err := e.own.Role().Get(ctx, rstr.RoleGetRequest_builder{
		Ref: rstr.RoleRef_builder{Slug: rstr.RoleRefBySlug_builder{
			Alias:  z.Ptr(agentRole),
			Tenant: rstr.TenantRef_builder{Id: t.GetId()}.Build(),
		}.Build()}.Build(),
	}.Build())
	if err != nil {
		return fmt.Errorf("role %s: %w", agentRole, err)
	}
	if missing := slices.DeleteFunc(slices.Clone(AllowMethods), func(m string) bool { return slices.Contains(r.GetMethods(), m) }); len(missing) > 0 {
		if _, err := e.own.Role().Patch(ctx, rstr.RolePatchRequest_builder{
			Ref:              rstr.RoleRef_builder{Id: r.GetId()}.Build(),
			Methods:          append(slices.Clone(r.GetMethods()), missing...),
			DateUpdatedForce: z.Ptr(true),
		}.Build()); err != nil {
			return fmt.Errorf("role %s: %w", agentRole, err)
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
	alias, err := s.TenantAlias(ctx)
	if err != nil {
		return Tenant{}, Person{}, "", err
	}
	uctx := frame.Without(ctx)
	seeded, err := s.em.r.Seed(ctx, rosterembedded.Seeding{Tenant: alias, Holder: login})
	if err != nil {
		return Tenant{}, Person{}, "", err
	}
	if name != "" && name != alias {
		if _, err := s.em.own.Tenant().Patch(uctx, rstr.TenantPatchRequest_builder{
			Ref:              rstr.TenantRef_builder{Alias: z.Ptr(alias)}.Build(),
			Name:             z.Ptr(name),
			DateUpdatedForce: z.Ptr(true),
		}.Build()); err != nil {
			return Tenant{}, Person{}, "", err
		}
	}
	// A seeding names nobody. Their name is what the workspace calls them,
	// and one with none goes by their login there.
	if _, err := s.em.own.Holder().Patch(uctx, rstr.HolderPatchRequest_builder{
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
	alias, err := s.TenantAlias(ctx)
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
	uctx := frame.Without(ctx)
	if _, err := s.em.own.Tenant().Add(uctx, rstr.TenantAddRequest_builder{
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
	ctx = frame.Without(ctx)
	req := rstr.HolderAddRequest_builder{
		Tenant: rstr.TenantRef_builder{Id: d.Id.Bytes()}.Build(),
		Alias:  alias,
		Name:   name,
	}
	if id != pdid.Nil {
		req.Id = id.Bytes()
	}
	v, err := s.em.own.Holder().Add(ctx, req.Build())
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
	ctx = frame.Without(ctx)
	v, err := s.em.own.Email().Add(ctx, rstr.EmailAddRequest_builder{
		Holder:  rstr.HolderRef_builder{Id: holder.Bytes()}.Build(),
		Address: strings.ToLower(strings.TrimSpace(address)),
	}.Build())
	if err != nil || !verified {
		return err
	}
	_, err = s.em.own.Email().Patch(ctx, rstr.EmailPatchRequest_builder{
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
	ctx = frame.Without(ctx)

	return s.issue(ctx, holder)
}

func (s *Store) issue(ctx context.Context, holder pdid.Id) (string, error) {
	res, err := s.em.own.Credential().Issue(ctx, rstr.CredentialIssueRequest_builder{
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
	ctx = frame.Without(ctx)
	_, err := s.em.own.Credential().Set(ctx, rstr.CredentialSetRequest_builder{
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
	ctx = frame.Without(ctx)
	_, err := s.em.own.Holder().Disable(ctx, rstr.HolderDisableRequest_builder{Ref: rstr.HolderRef_builder{Id: holder.Bytes()}.Build()}.Build())
	s.Recheck(holder)

	return err
}

func (s *Store) Enable(ctx context.Context, holder pdid.Id) error {
	if s.em == nil {
		return ErrExternal
	}
	ctx = frame.Without(ctx)
	_, err := s.em.own.Holder().Enable(ctx, rstr.HolderEnableRequest_builder{Ref: rstr.HolderRef_builder{Id: holder.Bytes()}.Build()}.Build())
	s.Recheck(holder)

	return err
}

// Invalidate voids everything a person of the embedded roster was issued
// before now: signing them out everywhere.
func (s *Store) Invalidate(ctx context.Context, holder pdid.Id) error {
	if s.em == nil {
		return ErrExternal
	}
	ctx = frame.Without(ctx)
	_, err := s.em.own.Holder().Invalidate(ctx, rstr.HolderInvalidateRequest_builder{Ref: rstr.HolderRef_builder{Id: holder.Bytes()}.Build()}.Build())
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
	ctx = frame.Without(ctx)
	_, err := s.em.own.Holder().Get(ctx, rstr.HolderGetRequest_builder{Ref: rstr.HolderRef_builder{Id: holder.Bytes()}.Build()}.Build())
	switch {
	case err == nil:
	case status.Code(err) == codes.NotFound:
		// A read leaves out somebody erased, who still has everything a
		// forgetting takes.
		if was, err := s.em.was(ctx, holder); err != nil || !was {
			return err
		}
	default:
		return err
	}
	err = s.em.r.Forget(ctx, holder)
	s.Recheck(holder)

	return err
}

// was says whether anybody was ever made by an identifier here, of one a read
// finds nobody by: whether somebody erased it is, forgotten or not, or nobody.
// roster's trail says so. Every write of a row is on it under the row's
// identifier, the erasing one among them, a forgetting blanks what a line says
// and leaves the line, and the roster in this process names no window for its
// trail, so none leaves.
func (e *embedded) was(ctx context.Context, holder pdid.Id) (bool, error) {
	vs, err := e.own.Audit().List(ctx, rstr.AuditListRequest_builder{
		Filters: []*rstr.AuditFilter{rstr.AuditFilter_builder{ObjectId: holder.Bytes()}.Build()},
		Size:    1,
	}.Build())
	if err != nil {
		return false, err
	}

	return len(vs.GetItems()) > 0, nil
}

// HasWayIn says whether somebody at the embedded roster has any way to sign in
// there. Everybody made there from here is given one, so somebody with none is
// one whose making was cut short before their password: [Store.Adopt] gives it
// to them.
func (s *Store) HasWayIn(ctx context.Context, holder pdid.Id) (bool, error) {
	if s.em == nil {
		return false, ErrExternal
	}
	v, err := s.em.own.Holder().SignsIn(frame.Without(ctx), rstr.HolderSignsInRequest_builder{Ref: rstr.HolderRef_builder{Id: holder.Bytes()}.Build()}.Build())
	if err != nil {
		return false, err
	}

	return !v.NoWayIn(), nil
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
// alone, so it can be run again; but for one with no way in, whom a run before
// made and did not get to give a password -- roster refused it, or whoever
// asked had gone -- who is given it now. Somebody it erased is said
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
	ctx = frame.Without(ctx)

	for _, p := range people {
		if p.Alias == Agent {
			return out, refusal.Errorf(codes.FailedPrecondition, "@%s/%s: the name Loft acts by at roster; nobody else can have it there", alias, p.Alias)
		}
		_, err := s.em.own.Holder().Get(ctx, rstr.HolderGetRequest_builder{Ref: rstr.HolderRef_builder{Id: p.Id.Bytes()}.Build()}.Build())
		switch {
		case err == nil:
			if in, err := s.HasWayIn(ctx, p.Id); err != nil {
				return out, err
			} else if in {
				continue
			}
		case status.Code(err) != codes.NotFound:
			return out, err
		default:
			// A read leaves out somebody erased, whose row stays -- an
			// identifier naming nobody, once forgotten -- and is nobody to
			// make again.
			if was, err := s.em.was(ctx, p.Id); err != nil {
				return out, err
			} else if was {
				out.Erased = append(out.Erased, p.Id)
				continue
			}
			if err := s.add(ctx, d, p); err != nil {
				return out, fmt.Errorf("@%s/%s: %w", alias, p.Alias, err)
			}
		}
		secret := password
		if secret == "" {
			secret, err = s.issue(ctx, p.Id)
		} else {
			_, err = s.em.own.Credential().Set(ctx, rstr.CredentialSetRequest_builder{
				Holder: rstr.HolderRef_builder{Id: p.Id.Bytes()}.Build(), Kind: "password", Secret: []byte(secret),
			}.Build())
		}
		if err != nil {
			// Left made, with no way in, which the next run finds them by:
			// roster makes nobody again under an identifier it erased, so
			// taking them back would leave nobody to give one to.
			return out, fmt.Errorf("@%s/%s: %w", alias, p.Alias, err)
		}
		out.Passwords[p.Alias] = secret
	}

	return out, nil
}

// add makes somebody of the tenant by the identifier and login they have
// here, with no way in yet.
func (s *Store) add(ctx context.Context, d Tenant, p Adoptee) error {
	own := s.em.own
	tref := rstr.TenantRef_builder{Id: d.Id.Bytes()}.Build()
	v, err := own.Holder().Get(ctx, rstr.HolderGetRequest_builder{
		Ref: rstr.HolderRef_builder{Slug: rstr.HolderRefBySlug_builder{Alias: z.Ptr(p.Alias), Tenant: tref}.Build()}.Build(),
	}.Build())
	switch {
	case err == nil && p.Alias == RosterAdministrator:
		// The one roster makes every tenant with, so that somebody can
		// administer it, and gives no way to sign in: here, the person of
		// that name is who it was for.
		id, err := pdid.From(v.GetId())
		if err != nil {
			return err
		}
		if err := s.ForgetPerson(ctx, id); err != nil {
			return err
		}
	case err == nil:
		return refusal.New(codes.AlreadyExists, "somebody else at roster already")
	case status.Code(err) != codes.NotFound:
		return err
	}
	_, err = own.Holder().Add(ctx, rstr.HolderAddRequest_builder{Id: p.Id.Bytes(), Tenant: tref, Alias: p.Alias, Name: p.Name}.Build())

	return err
}

func (s *Store) lookupOwn(ctx context.Context, holder pdid.Id) (Person, error) {
	v, err := s.em.own.Holder().Get(ctx, rstr.HolderGetRequest_builder{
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
