// Package cmd is this app's own wiring, and it is short on purpose.
//
// Everything that does not change from one app to the next is in payday. What
// is left is here, and it is deliberately **not** hidden behind a
// `payday.Serve(cfg)`: the stack, the order of the interceptors and which
// server the wall is on are the decisions a reader of an app most needs to be
// able to see, and a framework that hid them would be hiding the only part
// worth reading.
package cmd

import (
	"fmt"
	"maps"
	"net"
	"net/url"
	"path/filepath"
	"strings"
	"time"

	"github.com/lesomnus/payday/config"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/payday/trail"

	"github.com/lesomnus/loft/internal/identity"
	"github.com/lesomnus/loft/server/domain"
	"github.com/lesomnus/loft/server/levyan"
	"github.com/lesomnus/loft/server/mail"
	"github.com/lesomnus/loft/server/pd"
	"github.com/lesomnus/loft/server/retention"
	"github.com/lesomnus/loft/server/sso"
	"github.com/lesomnus/loft/server/storage"
)

// Name is what this app is called, and it is the only place it is written.
// The environment prefix and the names of the configuration files are derived
// from it -- APPTEST_DB_DSN, apptest.yaml -- by the loader `cli` makes with it,
// so there is nothing to keep in step.
const Name = "loft"

// Config is what this app is configured with.
//
// The framework cannot own this struct, since what an app is configured with is
// the app's. What it owns is the pieces: each of these is a payday type, and
// what is written here is only which of them this app has.
type Config struct {
	Server config.ServerConfig `yaml:"server"`
	Db     config.DbConfig     `yaml:"db"`
	Otel   config.OtelConfig   `yaml:"otel"`
	Watch  config.WatchConfig  `yaml:"watch"`

	// How long the trail keeps a row, per kind of thing. Every write this app
	// makes is recorded, and nothing else applies a window, so a deployment
	// that names none keeps all of it forever -- which is this field left
	// empty, and is the only honest default: a version upgrade is not the right
	// thing to decide how long somebody's evidence lasts.
	//
	// What the values are is what this app is regulated as, which payday cannot
	// know. `trail.Profiles` carries the sentence each number comes from.
	Audit config.AuditConfig `yaml:"audit"`

	// Auth is who people are (design 9.10).
	Auth AuthConfig `yaml:"auth"`

	// Spin is which process of the deployment runs the loops only one of them
	// may -- the sweeps, the mail, the outbox -- named rather than defaulted
	// for the reason the watch broker is (payday#54).
	Spin config.SpinConfig `yaml:"spin"`

	// Search is the engine a search asks and the index it keeps, payday's
	// (D31, D93): `engine: opensearch` and its options, the adapter's, or
	// nothing, which searches the database. See [Config.SearchEngine].
	Search config.SearchConfig `yaml:"search"`

	// App is what loft is configured with beyond payday's pieces.
	App AppConfig `yaml:"app"`

	// Admin is the operator's entry point, which `loft-admin serve` serves and
	// `loft serve` does not (design 6장, decision 17).
	Admin AdminConfig `yaml:"admin"`

	// Files is where attachments are kept, in place of the directory
	// `app.files` names: the sandbox's (`wasm`), which has none. No
	// configuration says it.
	Files storage.Store `yaml:"-"`
}

// AdminConfig is the operator's entry point: a listener of its own that only
// the operator's network reaches.
type AdminConfig struct {
	// Addr is where it listens: the loopback by default, and an address on
	// the operators' network at most -- never one the public reaches.
	Addr string `yaml:"addr"`
	// Keys are the operators, by name, each with a key as `env:NAME`,
	// `file:PATH` or the key itself: a request carries one as a bearer token,
	// and what it did is logged with the name. None is a door nobody opens.
	Keys map[string]string `yaml:"keys"`
}

// ListenAddr is where the operator's entry point listens.
func (c AdminConfig) ListenAddr() string {
	if c.Addr == "" {
		return "127.0.0.1:8081"
	}
	return c.Addr
}

// AuthConfig is how people are known: roster, beside this process or inside
// it (design 9.10, D26).
type AuthConfig struct {
	// Roster is an external roster's address and the key this deployment acts
	// with there -- or nothing, which runs roster in this process on a
	// database of its own: `roster.db` beside this one's SQLite file, or
	// `auth.roster.db`.
	Roster identity.Config `yaml:"roster"`

	// Sso is the issuer people sign in through -- roster's, in front of the
	// directory -- and the buttons the sign-in page draws for it (design
	// 9.10). Empty is no single sign-on.
	Sso sso.Config `yaml:"sso"`

	// SsoOnly turns signing in with a password off, on the page and from a
	// terminal (Terminal.Account is refused beside it while the tenant takes
	// one at roster, [Server.CheckPasswords]), which is what a
	// deployment whose people all arrive through Sso says (D28).
	SsoOnly bool `yaml:"sso_only"`

	// Terminal is where somebody signs in from a terminal (`loft auth login`):
	// through Sso's issuer, at roster's account app, or both (D98). Empty is
	// nobody, and a key of roster's for Loft is read either way.
	Terminal TerminalConfig `yaml:"terminal"`
}

// StateDir is the directory this deployment's SQLite file is in, which is
// where the roster in this process keeps its own; empty for a database that is
// not a file.
func (c Config) StateDir() string {
	if c.Db.Driver != "sqlite3" {
		return ""
	}
	v, _ := strings.CutPrefix(c.Db.Dsn, "file:")
	v, q, _ := strings.Cut(v, "?")
	if v == "" || strings.HasPrefix(v, ":memory:") || strings.Contains(q, "mode=memory") {
		return ""
	}

	return filepath.Dir(v)
}

// Replicas refuses what a deployment of several processes cannot be run with.
//
// A deployment says it is several processes by what it names: a lease other
// than `local` hands its loops to whichever process holds them, and a broker
// other than `memory` or `none` carries a write from one process to the
// others. Said either way, what each process makes up for itself stops being
// true of the rest, and the thing here a process makes up is the key the
// download links are signed with. Left empty it is a key per process, so a link
// one replica signed is refused by the next one the browser reaches -- now and
// then, by whichever way the balancer went, with nothing in a log about why.
//
// And where it is: a process told no `app.public_url` answers as if it were
// http://localhost:8080 -- its session cookie without `Secure`, its download
// links and its labels' codes on an address nobody opens -- which is right for
// a checkout and is a deployment nobody noticed was misconfigured (loft#40).
func (c Config) Replicas() error {
	var said []string
	if c.Spin.Lease != config.LeaseLocal {
		said = append(said, fmt.Sprintf("spin.lease: %s", c.Spin.Lease))
	}
	if b := c.Watch.Broker; b != config.BrokerMemory && b != config.BrokerNone {
		said = append(said, fmt.Sprintf("watch.broker: %s", b))
	}
	if len(said) == 0 {
		return nil
	}
	if c.App.SigningKey == "" {
		return fmt.Errorf("app.signing_key: %s says this deployment is several processes, and with no key "+
			"each makes one of its own -- a download link one signed is refused by the next. "+
			"Set the same key on every one (LOFT_APP_SIGNING_KEY)", strings.Join(said, " and "))
	}
	if c.App.PublicUrl == "" {
		return fmt.Errorf("app.public_url: %s says this is a deployment, and with no address it answers as "+
			"http://localhost:8080 -- its session cookie without Secure, its links and labels on an address "+
			"nobody opens. Set the address people open (LOFT_APP_PUBLIC_URL)", strings.Join(said, " and "))
	}

	return nil
}

// SearchEngine is the search block as the engine is built from it: the
// deployment's, and, for payday's OpenSearch adapter, `every_word: true` and,
// unless the deployment says, `force_refresh: true`.
//
// That option leaves out what the adapter's unspecified mode finds a value by
// when it holds only some of the words a text splits into -- `E2E-ABC12` found
// by its piece `2`, `kb-1` finding `KB-2`, a team found by the `팀` of a name
// it never had -- and Loft asks each word of a search on its own and wants a
// row to hold the whole of it (D93). It is how Loft searches, not how a
// deployment is run, so it is Loft's to set: a block that says `every_word`
// itself, either way, is refused as the process starts.
//
// And `force_refresh: true` when the block does not say it: the adapter's
// write then refreshes what it wrote at once, where by default it answers at
// the index's next scheduled refresh. A person waits on a call that saves a
// searched row -- the call answers once its row can be found (`search.Fresh`)
// -- and without it each such call answers up to the refresh interval later,
// a second. That is how the cluster is loaded and not how Loft searches, so a
// deployment may say it, either way, and is left as it wrote it: one that
// writes searched rows many times a second says `false`, and each call that
// saves then waits for the next refresh.
//
// The options are a copy, so `loft config` prints what the deployment wrote.
func (c Config) SearchEngine() (config.SearchConfig, error) {
	s := c.Search
	if _, ok := s.Options[everyWord]; ok {
		return s, fmt.Errorf("search.options: says %s, which is Loft's to set and not a deployment's: "+
			"Loft asks the engine for every word of what was typed (D93); take it out", everyWord)
	}
	if s.Engine != opensearchEngine {
		return s, nil
	}
	s.Options = maps.Clone(s.Options)
	if s.Options == nil {
		s.Options = map[string]any{}
	}
	s.Options[everyWord] = true
	if _, ok := s.Options[forceRefresh]; !ok {
		s.Options[forceRefresh] = true
	}
	return s, nil
}

const (
	// opensearchEngine is what payday's OpenSearch adapter registers itself
	// as (`searchopensearch.Name`), named here rather than imported: `cmd` is
	// what a sandbox links, and the adapter is the process's (`cli/driver.go`).
	opensearchEngine = "opensearch"
	everyWord        = "every_word"
	forceRefresh     = "force_refresh"
)

// EmbeddedInProduction says why this deployment looks like production while
// it runs roster in this process (`auth.roster.addr` empty): the PostgreSQL
// driver, which is what a deployment runs (design 9.4), or an address people
// open that is not this machine's. Nothing when roster is apart, or when
// neither is said.
//
// The roster in this process is there to make one server simple (design
// 9.10, the CE): it answers this process alone, keeps people and passwords
// beside Loft's own data, and is reached by no other app. A deployment beyond
// that -- SaaS, a dedicated one, several replicas -- runs roster apart. So
// `serve` says so when it starts, with these as the reasons, and starts all the
// same: a single server on PostgreSQL behind its own name is a deployment the
// embedded roster is for, and that is the operator's to say.
func (c Config) EmbeddedInProduction() []string {
	if !c.Auth.Roster.Embedded() {
		return nil
	}

	var why []string
	if d := strings.ToLower(c.Db.Driver); d == "pgx" || d == "postgres" {
		why = append(why, "db.driver: "+c.Db.Driver)
	}
	if u, err := url.Parse(c.App.PublicUrl); err == nil && u.Hostname() != "" && !local(u.Hostname()) {
		why = append(why, "app.public_url: "+c.App.PublicUrl)
	}

	return why
}

// local answers whether a host is this machine: `localhost` or a name under
// it, or a loopback address.
func local(host string) bool {
	host = strings.ToLower(strings.TrimSuffix(host, "."))
	if host == "localhost" || strings.HasSuffix(host, ".localhost") {
		return true
	}
	ip := net.ParseIP(host)

	return ip != nil && ip.IsLoopback()
}

// AppConfig is loft's own part of the configuration.
type AppConfig struct {
	// PublicUrl is where a browser reaches this server's HTTP listener, such
	// as http://localhost:8080. Download links and labels are made on it, and
	// its scheme says whether the session cookie needs HTTPS.
	PublicUrl string `yaml:"public_url"`
	// TrustedProxies is the proxies in front of this deployment whose
	// X-Forwarded-For is believed, each a network (`10.0.0.0/8`) or one
	// address (`server/clientaddr`). Empty believes nobody's, which is right
	// with nothing in front. Behind a proxy, it leaves every request coming
	// from the proxy, so a sign-in limit is one limit for everybody behind it.
	TrustedProxies []string `yaml:"trusted_proxies"`
	// AppUrl is where the UI is: PublicUrl when this server serves the built
	// UI, and the dev server's address during `npm run dev`. A scanned label
	// is sent there.
	AppUrl string `yaml:"app_url"`
	// Web is a directory holding the built UI, served at `/`. Empty serves
	// none, which is right while the UI runs on its own dev server.
	Web string `yaml:"web"`
	// Csp is how a page is held to its Content Security Policy
	// (`server/csp`): `report-only`, the default, has browsers report what a
	// page does that the policy does not allow to `/csp-report`, which logs
	// it; `enforce` stops it as well; `off` says neither. Framing is refused
	// whatever this says.
	Csp string `yaml:"csp"`

	// Files is the directory attachments are kept in.
	Files string `yaml:"files"`
	// SigningKey signs the short-lived download links, and is what a key the
	// sessions' keys are kept under is made from (`session.KeyFrom`): a
	// session's key and a terminal's are kept as an HMAC under it, which
	// nobody who may only write the database can make. Rotating it
	// signs everybody out. Empty makes one per process, which means a link
	// stops working and everybody is signed out when the process restarts --
	// and, in a deployment of several, on every process but the one that
	// signed it, which `serve` refuses (see [Config.Replicas]).
	SigningKey string `yaml:"signing_key"`

	Session SessionConfig `yaml:"session"`

	// Locale is what a workspace that says nothing of its own is told in: its
	// zone, an IANA name, and its currency, ISO 4217. Unset are Asia/Seoul and
	// KRW. A workspace's owner says its own (#144).
	Locale LocaleConfig `yaml:"locale"`
	// NoShowAfter is how long after a room reservation begins it is released
	// when nobody checked in. Zero holds nobody to checking in. A workspace
	// that says its own is held to that (#144).
	NoShowAfter time.Duration `yaml:"no_show_after"`
	// Sweep is the wait between passes of the background work.
	Sweep time.Duration `yaml:"sweep"`

	// Retention is the deployment's half of design 8: whether a window
	// destroys anything at all, and the grace a shorter one waits out.
	Retention RetentionConfig `yaml:"retention"`

	// Workspaces is a workspace's end (D29).
	Workspaces WorkspacesConfig `yaml:"workspaces"`

	// Mail is the SMTP server what goes to a mailbox is sent through -- a
	// notification worth one. With no host, nothing is sent.
	Mail mail.Config `yaml:"mail"`

	// Members is what becomes of a member whose holder roster erased (design
	// 9.10).
	Members MembersConfig `yaml:"members"`

	// Billing is what this deployment's workspaces are billed by (design 7,
	// D59). Unset bills nobody, and measures nothing.
	Billing BillingConfig `yaml:"billing"`
}

// BillingConfig is the billing service a deployment's workspaces are billed
// by: levyan (levyan#14), which what each workspace holds is measured for
// and handed to -- every workspace once a day, and each before it is
// destroyed (`meter.Reader`, `server/closing`).
type BillingConfig struct {
	Levyan levyan.Config `yaml:"levyan"`
}

// MembersConfig is how long a member whose holder roster erased waits before
// they leave the workspace.
type MembersConfig struct {
	// ForgetAfter is how long after roster erased a member's holder they
	// leave here -- their person record pseudonymized, their membership
	// ended -- if roster has not restored it by then. It is roster's own
	// grace (`holder.forget_after`) and is kept equal to it: shorter, and a
	// member roster restores comes back to nothing; longer, and this keeps who
	// somebody was after roster has forgotten them. Unset is 30 days, which is
	// roster's default.
	ForgetAfter time.Duration `yaml:"forget_after"`
	// Every is how often the members still leaving are looked at. Unset is an
	// hour.
	Every time.Duration `yaml:"every"`
	// Reconcile is how often every member is asked about at roster, and the
	// ones it has nobody by begin to leave: what `loft identity reconcile
	// --yes` does, done by the deployment, for an erasure the stream did not
	// carry (design 9.10). Unset is a day; zero or negative turns it off.
	Reconcile *time.Duration `yaml:"reconcile"`
}

// DefaultForgetAfter is how long an erased member waits when the
// configuration says nothing: roster's own default grace.
const DefaultForgetAfter = 30 * 24 * time.Hour

// Grace is how long an erased member waits.
func (c MembersConfig) Grace() time.Duration { return or(c.ForgetAfter, DefaultForgetAfter) }

// Interval is how often the members still leaving are looked at.
func (c MembersConfig) Interval() time.Duration { return or(c.Every, time.Hour) }

// ReconcileEvery is how often every member is asked about at roster, and zero
// when it is not.
func (c MembersConfig) ReconcileEvery() time.Duration {
	if c.Reconcile == nil {
		return 24 * time.Hour
	}
	return max(*c.Reconcile, 0)
}

// WorkspacesConfig is a workspace's end (D29). Its address is the tenant's at
// roster (D86), and nothing here says it.
type WorkspacesConfig struct {
	// RestoreWithin is how long a closed workspace may be restored before it
	// is destroyed (D29). Unset is 30 days. A workspace that says its own
	// restore window is held to that (`restore_days`, #144).
	RestoreWithin time.Duration `yaml:"restore_within"`
	// Every is how often closed workspaces are looked at. Unset is an hour.
	Every time.Duration `yaml:"every"`
}

// Restore is how long a closed workspace may be restored.
func (c WorkspacesConfig) Restore() time.Duration { return or(c.RestoreWithin, 30*24*time.Hour) }

// RetentionConfig is the deployment's half of design 8: whether a window
// destroys anything at all, how long a window made shorter waits, and how
// often the history is gone over.
//
// How long a workspace keeps its history is its own, its owner's to say
// (`TenantService.Configure`, D36). What is here is the deployment's consent
// and its grace.
type RetentionConfig struct {
	// Apply lets a keep window destroy what is past it: loft's own history,
	// and the trail of the writes that made it. Off, which is the default, the
	// windows are still read -- a dry run answers, and a workspace's settings
	// say what they would take -- and nothing is removed. Design 8 makes
	// destruction wait until notice, export, grace and holds are settled, and
	// this is the deployment saying they are.
	Apply bool `yaml:"apply"`

	// Grace is how long a window a workspace makes shorter -- its history's or
	// its access record's -- waits before it is the shorter one, keeping the
	// longer one meanwhile, so that a mistake undone in time has destroyed
	// nothing. Empty is 30 days, as long as a closed workspace may be restored
	// by default.
	Grace time.Duration `yaml:"grace"`

	// Every is how often what the keep windows no longer reach is taken out of
	// the history, when Apply lets it be. An hour by default.
	Every time.Duration `yaml:"every"`
}

// Defaults is this as what `server/retention` reads.
func (c RetentionConfig) Defaults() retention.Defaults {
	return retention.Defaults{Grace: c.Grace, Apply: c.Apply}
}

// RetentionDefaults is what `server/retention` reads of the configuration
// under the trail's policy `p`: what a workspace that says nothing of its
// access record gets (#144), the least it is kept, the grace, and whether a
// window destroys.
func RetentionDefaults(c Config, p trail.Policy) retention.Defaults {
	d := c.App.Retention.Defaults()
	d.Access = LifeOf(p.For(pd.AccessDomain))
	d.AccessFloor = FloorOf(p, pd.AccessDomain)

	return d
}

// FloorOf is the least the trail keeps a kind whatever a tenant answers: the
// longer clock of the deployment's floor for it, `audit.min` and
// `audit.by.<kind>.min` together. Zero is none.
func FloorOf(p trail.Policy, d pdid.Domain) time.Duration {
	f := p.Min
	if v, ok := p.MinBy[d]; ok {
		f.Retain, f.Destroy = max(f.Retain, v.Retain), max(f.Destroy, v.Destroy)
	}

	return max(f.Retain, f.Destroy)
}

// LifeOf is how long a window keeps a row at all: zero is forever.
func LifeOf(k trail.Keep) time.Duration {
	switch {
	case k.Destroy > 0:
		return k.Destroy
	case k.Discard:
		return k.Retain
	default:
		return 0
	}
}

// LocaleConfig is where a workspace is when it says nothing of its own.
type LocaleConfig struct {
	// Timezone is where a date said without a zone is: Asia/Seoul unset.
	Timezone string `yaml:"timezone"`
	// Currency is what a new amount is priced in: KRW unset.
	Currency string `yaml:"currency"`
}

// SessionConfig is how long a browser stays signed in.
type SessionConfig struct {
	// Idle ends a session nobody used for this long.
	Idle time.Duration `yaml:"idle"`
	// Lifetime ends any session this long after it began.
	Lifetime time.Duration `yaml:"lifetime"`
}

// Public is PublicUrl, parsed, with the default a checkout runs on.
func (c AppConfig) Public() *url.URL {
	u, err := url.Parse(c.PublicUrl)
	if err != nil || u.Host == "" {
		u, _ = url.Parse("http://localhost:8080")
	}
	return u
}

// Links is where every link this deployment makes begins: its own address
// (design 9.9).
func (c AppConfig) Links() domain.Links {
	return domain.Links{App: c.App(), Public: c.Public().String()}
}

// App is AppUrl, or the public address when the UI is served from it.
func (c AppConfig) App() string {
	if c.AppUrl != "" {
		return c.AppUrl
	}
	return c.Public().String()
}
