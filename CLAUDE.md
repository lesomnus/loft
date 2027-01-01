# Working on loft

A [payday](https://github.com/lesomnus/payday) app. Most of it is **generated
from `proto/`**, so the usual shape of a change is: edit the schema, regenerate,
then write the part no schema can state.

`README.md` is what it is and how to try it, `docs/guide/` how each person
uses it, `docs/dev/` how each part works and runs, `design.md` why it is
shaped this way, and `report.md` the decisions the prototype made.

## Until launch, nothing is kept for an earlier build

Nobody uses Loft yet, and until launch a change that breaks what an earlier
build stored, exported or was configured with carries no way forward: no
step in `loft migrate`, no reader of the old shape, no config word kept for
it, and no doc that tells somebody how to bring one along. It moves the
**compatibility epoch** instead -- `.github/compat-epoch`, one integer,
bumped in the change that breaks -- and staging is made again from nothing.
That is the owner's decision (대표, 2026-11-09), on Claude's recommendation;
the epoch file and how CI reads it are Claude's.

CI's `upgrade` job migrates and restores what the build before made only
between builds of one epoch, so within one it says whether a change breaks
an earlier build; across one it builds nothing and says why. `OLDEST`, the
oldest build a deployment runs, moves to the first build of a new epoch once
staging runs it.

Epoch 2 is payday#224 (2026-11-10). payday's `Event` declares its `desc`
disabled, so no row holds a sentence, and the overlay that made `desc` a
column of Loft's is gone. A store an epoch-1 build made still has
`event.desc`, NOT NULL with no default, and a migration drops no column: in
it, every event written after `loft migrate` would fail. Nothing drops it.

Epoch 3 is D84 (loft#342): nothing tells levyan of an account, and a store an
epoch-2 build made keeps `levyannotice.account`, NOT NULL.

Epoch 4 is D85 (#331): a deployment serves one roster tenant, the workspace
and a member are the roster tenant and holder by their identifiers, and a
session names the member. An epoch-3 store keys memberships by identifiers
of their own and sessions by accounts, and its people would sign in as
somebody new.

Epoch 5 is D86 (#331): a member is the holder at roster by identifier alone,
and the workspace's address is the tenant's at roster. An epoch-4 store keeps
`session.account`, NOT NULL, `holder.account` and the `aliashold` table, and
its exports hold `Holder.account`.

Epoch 6 is D87 (#332): members are roster's to add, and there are no
invitations. An epoch-5 store keeps the `invitation` table and
`holder.party`, its exports hold `Holder.party`, and its events of the kinds
gone (`invitation.*`, `party.invite`, `party.password`, `party.deactivate`)
no longer read.

Epoch 7 is D89 (#334): what somebody may call is what the roles roster binds
them hold. An epoch-6 store keeps `holder.role` and its exports hold
`Holder.role`, its events of the kind gone (`party.role`) and the
`ownerless` of its `account.depart` no longer read, and its roster has none
of the roles Loft asks about, so nobody would sign in.

Epoch 8 is roster's epoch 22 (loft#356, Claude's, 2026-11-28): roster
carries nothing from before its `ad13c3b1`, so the roster an epoch-7 build
ran -- the one in this process, on `auth.roster.db`, and the one beside it
-- is made again, and Loft is installed in it as an app whose roles are its
own (`loft-app`, `loft-everything` and roster's `app-administrator`, on
either roster): an epoch-7 store's members, its workspace and its roles at
roster are under identifiers and in roles the new roster does not have.
payday's grant ends at `date_expired`, so an epoch-7 store's
`entitlement.date_expires` is read by nothing, and `server.tls` and
`app.billing.levyan.tls` name no files any more (`cert`, `key`,
`client_ca` and `ca` hold the PEM or `${file:…}`), so an epoch-7
configuration that says `cert_file`, `key_file`, `client_ca_file` or
`ca_file` there is refused. Loft's own two keys that named a CA's file,
`auth.roster.ca_file` and `app.search.opensearch.ca_file`, are values the
same way (`auth.roster.ca`, `app.search.opensearch.ca`), and an epoch-7
configuration that says either is refused too.

Epoch 9 is levyan's epoch 3 (loft#357, Claude's, 2026-11-29): an end is
`date_expired`, as payday names it, in levyan's API, and Loft's copy of it
follows name for name, so what `PaymentService` answers of a credit, an
allowance and a pool is `dateExpired`, and a page of an epoch-8 build reads
no end of any. Loft's own four are `date_expired` too, one name for one
thing: a reservation's hold, a session's end, a terminal's sign-in's and an
attachment's address's (`AttachmentUrlResponse`, which `AssetService` and
the others answer as `dateExpired`). An epoch-8 store keeps
`reservation.date_expires`, `session.date_expires` and
`clilogin.date_expires`, which nothing reads; all three take NULL --
`CliLogin`'s `default: ""` is the build's, not the database's -- so a row
written after `loft migrate` fails on none, and instead its holds never
run out, its sessions end only when idle, and its terminals waiting to be
signed in are over. Its exports hold `Reservation.dateExpires` in
`rows/reservation.jsonl`, for a reservation held as it was exported, and a
restore refuses that line; sessions and sign-ins are not exported.

Epoch 10 is levyan's epoch 4 (loft#358, Claude's, 2026-11-29): a moment is
named for its event in the past tense, payday's rule, at the owner's word
("모두 과거형으로 바꿔"), in levyan's API, and Loft's copy of it follows name
for name, so what `PaymentService` answers of a dunning is
`dateNextRetried` and `dateGraceEnded` and of a collection `dateEnded`, and
a page of an epoch-9 build, reading no `dateNextRetry`, says of a failed
charge that no retry is to come. Nothing of these is stored. Loft's own
moments named by a verb in another tense take its past participle too: a
workspace's `date_destroyed` (`Tenant`, and the `workspace.close` event's),
a member's `date_left` (`Holder`), and a workspace's windows as an operator
reads them, `date_kept_until` and `date_access_kept_until`
(`OperatorTenantWindow`; in JSON `dateKeptUntil` and
`dateAccessKeptUntil`). An epoch-9 store keeps `tenant.date_destroy` and
`holder.date_leaving`, which nothing reads; both take NULL, so a row
written after `loft migrate` fails on neither, and instead a workspace
closed there is never destroyed by the sweep (it looks for a
`date_destroyed` passed), may be restored at any time, and its closed page
names no day, and a member who was leaving is in good standing again until
the next reconcile marks them from then, to wait the whole grace. Its
events are stored as JSON and read without what a field no longer names,
so its `workspace.close` events read with no day, which nothing reads of
them. Its exports hold `Tenant.dateDestroy` in the manifest of a closed
workspace, `Holder.dateLeaving` in `rows/holder.jsonl` for a member
leaving, and `dateDestroy` in the `workspace.close` events of
`rows/event.jsonl`, and a restore refuses each.

Epoch 11 is D93 (Claude's, 2026-12-09): the search index is payday's. The
queue of what is to be indexed is payday's `SearchStale` (domain 52, in
`proto/loft/search.proto`), in the table Loft's own of domain 46 had, and
an epoch-10 store keeps that one's `searchstale.key`, NOT NULL, and its
`kind` as text: in it every write to a searched row would fail once an
engine is named, and nothing drops them. An epoch-10 configuration that
says `app.search.opensearch` is refused as it is read, and its variables,
`LOFT_APP_SEARCH_OPENSEARCH_*`, are read by nothing -- which a process
says as it starts, and then its database answers a search: the engine is
payday's `search` block (`search.engine`, `search.options`).
The indexes an epoch-10 build made in a cluster, `<index>-assets`,
`-parties` and `-models` and theirs, are no epoch-11 build's to remove.

From launch the rules below that keep an earlier build's data readable
apply, and the epoch does not move without the owner's word.

## Regenerate after touching the schema

```sh
go tool pd gen .          # messages, ent schema, servers, layers
go tool pd gen --ts .     # and the TypeScript half
go tool pd gen --check .  # what CI runs: fails if anything moved
```

A generated file that was not regenerated **compiles perfectly and is wrong**.
If you edited anything under `proto/`, you are not done until `pd gen --check`
exits 0.

```sh
go tool pd doctor .       # what would go wrong, before it does
scripts/doctor.sh         # what CI runs: fails on what it says that is not known there
```

Doctor fails only what would stop a generation, and passes its advice;
`scripts/doctor.sh` keeps the advice read already, each by its first line
with what it is, and fails on the rest. Fix what it says, or add it there.

## Upgrading payday

```sh
(cd ts && npm ci)                       # pd upgrade runs protoc-gen-es from ts/node_modules
go get github.com/lesomnus/roster@<the roster generated with that payday>
go tool pd upgrade --payday <version>   # go get, buf.lock, tidy, its floors, and its pd gen --ts
```

`npm ci` in `ts` first: without it `pd upgrade` stops at once, finding no
`protoc-gen-es`. roster next: loft links the roster generated with the payday it links, and a
generated stamp from another payday is refused when it runs. `pd upgrade`
moves `buf.lock`'s pins to the commits the new payday is built against, and
says each it moved; it commits nothing. Renovate leaves payday, protobuf-orm and roster alone
(`renovate.json`, payday's `renovate/app` preset) -- only this moves them.

## Logging an error

```go
log.From(ctx).ErrorContext(ctx, "what failed", slog.Any("err", err))
```

The error itself, never `err.Error()`, and one to a record: the OpenTelemetry
bridge makes an error value the record's `exception.type` and
`exception.message`, and of two errors keeps the last. A second failure is a
record of its own, or `errors.Join`ed into the one (payday's
`docs/guide/server.md`, "Logging an error").

## Do not edit — regenerate

| | |
| --- | --- |
| `*.g.go`, `*.pb.go` | wherever `go_package` puts them |
| `server/bare/`, `server/pd/`, `internal/ent/` | in whole |
| `proto/payday/` | in whole — payday's entities, **copied** in |
| `proto/**/*_svc.g.proto` | the generated contract of an entity |
| `ts/gen/` | in whole |

**`.g` means a generator wrote it.** Everything else is yours — including
`proto/app/*.proto`, `proto/ext/**` (overlays), `cmd/`, and `ts/src/`.

To add a field to one of payday's entities, write an **overlay** in
`proto/ext/payday/`. Editing `proto/payday/` directly is undone by the next
generation.

## Adding an entity

```sh
go tool pd entity add --tenanted --watch Widget .
```

Use this rather than writing the file. It picks a free domain number and writes
the tenancy out — the two things that are cheap to get wrong and expensive to
find later.

Field numbers are read by name across every entity:

- **1** key · **2** tenant · **3** *yours, a set smaller than a tenant* ·
  **4** `alias` · **5** `name` · **6** `desc` · **7** `labels` ·
  **13/14/15** the timestamps
- **8–12 and 16+** are yours. An entity that does not want 4–7 **leaves those
  numbers empty** rather than spending them on something else.

A field says a default only where a row nobody set it for means something:
a time's `default: ""` is now when an `Add` leaves it out (`pd gen` refuses a
time that says neither that nor `nullable`), and a workspace's own setting is
the deployment's. A default is no way to bring
along the rows an earlier build wrote: until launch a field those rows lack,
which a new row has to have and no default means anything for, breaks the
store, and moves the epoch instead. A new entity breaks nothing -- an export
with no file for a table has no rows of it -- and moves no epoch.

Renaming one keeps its domain number. From launch it keeps its events'
messages too -- `past.lock` holds them -- and the schema says what it was
called (`(payday.entity).formerly`, D77), so that what is stored under the
old name is moved, not left: its table by `loft migrate`, before anything
looks for it (`rename.Tables` with `pd.TableRenames`, first in
`cli.Migrate`), and the chunks of the trail's archive labelled with the old
word are read as the kind's. Until launch a rename says no former name, and
moves the epoch.

## Writing a layer

A layer embeds `Overlay` — and must also write `WithDriver`, which nothing
inherits:

```go
func (s Core) WithDriver(drv dialect.Driver) (api.Server, error) {
	next, err := enttx.Rebind(s.Next(), drv)
	if err != nil {
		return nil, err
	}

	return New(next), nil
}

var (
	_ api.Server               = Core{}
	_ enttx.Binder[api.Server] = Core{}
)
```

Leave it out and **nothing fails until a transaction is opened** — a
multi-write RPC — because `enttx.Rebind` asks at run time. `pd doctor` finds it.

Note it is `enttx.Rebind(s.Next(), ...)` and not `s.Next().WithDriver(...)`:
`Next()` answers the generated `Server` interface, which deliberately has no
such method.

**Do not edit the generated `Gate`.** Your authorization goes in your own layer
in front of it, or into the `gate.Policy` you inject.

A rule about the row an `Add` writes goes on the server behind with
`bare.<E>WithAddRule` rather than in an `Add` you override: an entity that asks
for `AddMany` (`Fact` does) is written by both, and an override says it of one
(payday's `docs/guide/server.md`).

## Two servers, and one of them has no wall

`cmd/serve.go` builds `Walled` and `Ungated` (and `Base`, which is `Ungated`
without the domain layer). `Ungated` is not a privilege — it is an instance the
wall was never installed on, for work that cannot be done from inside a tenant
(`init`, resolving who is calling, the background sweeps).

**Never hand `Ungated` to anything a caller can reach.** There is no superuser
flag to check; the wiring is the whole of the control.

The one door that writes as the deployment on request is the operator's entry
point, `loft-admin serve` (`server/admin`, `cli/admin`): its own binary, on
`admin.addr`, behind operator keys. `loft` must never import either package --
`go list -deps ./cmd/loft` is how to check.

It serves gRPC as Connect (D74, design 9.15): an entity's RPC where it is what
an operator does (`TenantService.Close`, a contract's `Add`), the same request
served as the operator, and `Operator<X>Service` (`proto/loft/operator.proto`)
for what is no entity's -- which the public server never registers. What it
serves is one table, `operator.Table` (`server/operator`, where the terminal reads it too); a method not in it is refused. The
operator is a name in `admin.keys` and the identifier it makes
(`server/operator`, domain 11, no row), carried in the context and not in a
frame: `access.Config.Operator` names them on a read's row,
`domain.Deps.System` frames the deployment's work in a workspace as theirs,
and a write past the domain layer is framed as theirs in no workspace
(`operator.Frame(ctx, pdid.Nil)`) -- a row behind no wall is filed under the
frame's tenant, and a held address must outlive the workspace it was about.
So the past, the trail and the access record name them while the domain
decides as the deployment. A hand-written proto cannot import the generated `*_svc.g.proto`,
so the operator's requests name a workspace with `OperatorTenantRef`.

Everything an operator does is asked of it, by `loft` on an operator's
connection (design 9.16, D75): the commands a person runs, at their schema
paths, and the operator's own beside them, which say `(operator)` in the
help (`cli/operator.go`, `cli/tenant.go`, `cli/trail.go`, ...). `loft-admin`
serves the entry point and asks it nothing. The box keeps `init`, `migrate`,
`serve`, `config env` and `version` -- the deployment's own life, run where
there is no server to ask -- and nothing else: a new thing an operator does
is an RPC at the entry point, a row of the table and a command of `loft` that
asks it, never a command of `loft` that opens the database, which would be a
second door that names no operator. A long one is
a server stream that says it is still at it and stops with its call
(`admin.working`); a file goes up or down as bytes in the call, and what a
file is checked against -- a key the operator holds -- stays with the CLI.
Each says what it would do until `--yes`, a `dry_run` the RPC takes; a dry
run's test holds every table to what it was.

## The wall is a predicate, so it only applies to reads

`Add` has no row to narrow, so it is gated in the generated `Gate` layer
instead. If you are reasoning about who may create something, that is where it
is decided.

## Running

```sh
go run ./cmd/loft init --demo   # the workspace, its owner `admin`, and five teams to try things on
go run ./cmd/loft serve         # :8080 serves the UI in ts/dist and the API
go run ./cmd/loft config env    # every variable this can be told through

cd ts && npm install && npm run build   # or `npm run dev` on :5173, proxied to :8080
```

`cd ts && npm run studio` is Nox Studio on the Loft that runs in the page
(`scripts/sandbox.sh` builds it and the demo's rows into `ts/studio/.sandbox`;
`docs/dev/studio.md`). So what `cmd` reaches must also link for `js/wasm`,
which the `go` job builds, and what only a process can do goes behind `!js`.
The demo `init --demo` makes is in `internal/setup`, for both. After a change
of the schema, `PDTEST_UPDATE=1 go test ./wasm/schema` writes `schema.sql`
again, or `go test ./...` fails.

`server.tls` is both listeners', gRPC's and the browser's: with a certificate
the HTTP port answers TLS alone, health checks included, and with a client CA
it asks a browser for a certificate too (`docs/dev/security.md`). Empty, which
is what `deploy/` has behind its proxies, both are plaintext. The operator's
entry point reads none of it.

`init` puts up the roster tenant `auth.roster.tenant` names -- `loft`
unless it names another -- as the workspace, and prints the owner's
password; everybody `--demo` makes signs in with `demo1234`. Delete `data/` to start over -- and when the epoch has moved,
since nothing migrates across one. PostgreSQL is
`LOFT_DB_DRIVER=pgx LOFT_DB_DSN=...`, and `cli.Migrate` then also installs
`cli/pg.sql` -- the constraints the schema cannot state. The roster in this
process then needs a database of its own named too:
`LOFT_AUTH_ROSTER_DB_DRIVER` and `LOFT_AUTH_ROSTER_DB_DSN`.

The browser tests are `ts/e2e` (`cd ts && npm run build && npx playwright
test`; `docs/dev/testing.md`). Playwright starts a loft of its own -- `e2e/serve.sh`: this
checkout, `init --demo`, a database in `ts/test-results/`, or with
`E2E_POSTGRES` two made fresh on that PostgreSQL -- so they never touch
`data/`; and for the server that signs in through `auth.sso`, an issuer of
its own (`e2e/issuer.sh`: `internal/oidctest`, served by its `cmd/oidctest`).
A deployment serves one workspace, so a test that changes the workspace
itself -- where it is, what it keeps -- runs on a server of its own
(`playwright.config.ts`), and the billing tests run one after another on
theirs, each from what the test's levyan says of a workspace it has just met.
CI runs them on both databases. A change to a page a flow goes through is not
done until they pass; find things by role and label, as a person does.

A deployment people use runs roster beside Loft (D91), and the roster in
this process is for tests, development and trying Loft out. `deploy/compose`
is the whole of it on one host -- roster's user console on a host of its own,
Loft installed in the tenant and calling with its key -- and CI's `bundle`
job runs it from nothing to a sign-in, in the order its README gives.
`deploy/k8s` is the base that attaches to roster's own reference deployment;
its rig (`scripts/cluster.sh`, the `cluster` job) runs the embedded roster.
The rig runs every k3d call with a kubeconfig of its own, `cluster delete`
included: never run k3d against the default kubeconfig, which on a desk is
somebody's real clusters.

The page is built of Nox (`@lesomnus/nox`), and how it is laid out is in
`docs/dev/ui.md`: a route (`pages/<area>/<page>.tsx`) reads and writes, and a
view beside it (`*.view.tsx`) draws plain values, in the app and in Nox Studio
alike. Nox's layout primitives arrange a page and everything on it is a
component of Nox's; `ts/src/components/` is what the app alone has. What Nox
lacks is Nox's to add, never a reason to draw it here by hand.

An agent makes a component of the app's own only when a person asks for
one. What a page needs and Nox has not uses the nearest thing of Nox's,
marked `NOX-GAP(<name>)`, and is reported to Nox. Every view has examples,
which `npm run check` holds it to, and `docs/dev/studio.md` is how a page or
a view is opened in Nox Studio with the app's own data.

## Signing in

People, their passwords and whether they may sign in are **roster's**
(`internal/identity`, design 9.10). `auth.roster.addr` names an external one;
empty runs one in this process on its own database (`roster.db` beside Loft's
SQLite file, or `auth.roster.db`), reached over `bufconn` -- for tests and for
trying Loft. Either is reached by what roster ships for the apps that ask it
(D95), and Loft imports nothing else of roster's but its API (`rstr`):
`embedded` is the one in this process, `tenancy` the connection to one of its
own and which tenant its key is of, `standing` and `reach` what is asked over
either, and `rostertest` an external one for a test. What is missing there is
roster's to add, never a reason to import what is behind it.

**A terminal's bearer (D98)** is read beside the cookie by roster's
`relying.Api` (`identity.Store.Bearer`, `bearers` in `cmd/terminal.go`): a key
of roster's for Loft, on any deployment, and an access token of
`auth.sso.issuer`'s where `auth.terminal` names a client and an audience. Where
a terminal signs in is `auth.terminal`'s to say and is answered at
`/.well-known/roster-terminal`, 404 with none, never the page. It makes a
first-time member as a browser's sign-in does and never takes up a membership
ended here (`tenancy.Members.Enter`): a terminal renews its token with nobody
there. The embedded roster has neither an account app nor an issuer, so no
terminal signs in to a checkout. A new method Loft asks roster is a new release
in `deploy/roster/app.yaml`, and a key made before does not have it.

**One tenant (D85).** A deployment serves one roster tenant,
`auth.roster.tenant` -- `loft` on the embedded roster; on an external one the
tenant of its key, which is that tenant's own (`rt_`, roster's `docs/apps.md`
shape C), and a tenant named is held to it -- and that tenant **is** the
workspace: `loft init` puts the Loft tenant up by its identifier and alias. A
member is a holder of that tenant at roster, and their `Holder` here has the
same identifier and nothing else that says so (D86): made the first time they
sign in (`tenancy.Members`), a member, with the person record this workspace
keeps at an address roster holds as checked for them, or a new one. Who is a
member is roster's (D87): they are added and taken away, and how they sign
in is set, at roster's screens -- the people screen links to its user
console, `auth.roster.console_url` -- and Loft keeps the person records and
which membership each is. What they may call is roster's too (D89): the
roles bound to them there, which are the tenant's to rename, split, narrow
and bind (see **What may be called**); somebody it binds no role of Loft's
is refused at sign-in (`tenancy.ErrNoRole`). A membership ended here -- the
person forgotten, or gone from roster past its grace -- is theirs again when
roster vouches for them again (D88): the same row taken up again (on the
trail as `tenancy.Readmitted`), with a person record found or made as for
anybody new and none of the sessions it had, and what roster binds it as it
was; `loft holder add` does the same while roster has them. An
administrator links a person record to a membership by hand
(`PartyService.LinkMember`, `UnlinkMember`), and a membership taken off its
record is no record's until one is linked to it. Nothing is chosen -- there
is no workspace in a request, no `/@alias`, and no account layer.

**The address is roster's (D86).** The workspace's alias is the tenant's at
roster: `init` writes it, a restore takes it (`offboard.Deployment.Serves`),
and `serve` takes it again as it starts (`Server.Follow`, `tenancy.Follow`),
so a tenant renamed at roster is the workspace's address from the next start
-- and signs people in meanwhile, since nothing asks roster by it. Nobody
here moves it: the domain layer refuses an alias in `TenantService.Patch`,
and an operator has no command for it.

A browser signs in at `POST /session` (`server/session`): the password goes to
roster's `VouchService.Verify`, and the session -- a `global` row, written
through ent, served by no RPC -- names the **member**. `cmd.Resolver` frames
every call as that holder, and every call is held to what roster says of them
now (`identity.Store.Held`, cached `HeldTtl`); a roster that cannot be asked
serves no session. A right password that is half a sign-in at roster -- a
second factor kept, or asked by the tenant and not set up yet -- is
`session.SecondFactor` beside 403, not counted as a failure: the rest is on
roster's pages, through the issuer. `GET /session` (`session.Who`) is what the page asks first:
who the session is, what it is narrowed to, and the workspace -- its zone, and
whether it is closed and until when, which no RPC answers then.

An external roster's sync stream (roster's `standing` package, roster#210:
`identity.Store.Accounts().Follower`, run from `cmd/serve.go` in every
process) is handed to `server/lifecycle`, so that roster's word lands
when it is said: signed out everywhere ends the sessions that began before it,
suspended or erased ends them all, and erased marks the membership
`Holder.date_left`. roster's `restore` and `forget` are on the
stream too since roster#215 -- a restore is an event about somebody that is
no erasure, and clears the mark -- but the stream does not replay what was
said while Loft was not listening, so whatever acts on a mark asks roster
first. That is `Lifecycle.Sweep`: past `app.members.forget_after`, a member
roster still has nobody by leaves (`domain.Deps.Depart`: pseudonymized as
개인정보 삭제 is), and one roster has again stops leaving. Nothing is handed
on: who owns the workspace is whom roster binds `loft-owner`, which a
member leaving here does not change (D89). `loft identity depart` does it now
for one member, and `Lifecycle.Reconcile` finds what the stream missed -- it
replays nothing -- every `app.members.reconcile` by itself, and now with
`loft identity reconcile`. While roster cannot be asked the sweep decides
nothing of whom it could not ask, and fails no pass for it.

Loft is an app at roster (roster's `docs/apps.md`), installed on either
roster by one road from one document (D92, D96): `roster app install --file`
beside it, from `deploy/roster/app.yaml`, and `Install` of roster's `embedded`
in this process (`identity.embedded.agent`), from the same document in Go
(`internal/identity/document.go`). Tests hold the two to each other and to
what the code asks. **A method Loft newly asks of roster is a new release at
the end of both, and a release that shipped is never edited**, before launch
as after it: the tenant records the last release it has had
(`roster.app.release` on Loft's holder), and an edit to that one never
reaches it. The document names no role: the ones Loft ships are written and
widened by Loft, from `policy.Releases` (D90).
Its `allow` is `identity.AllowMethods`, roster's role `loft-app`: what Loft
asks roster, and no verb over Loft's roles, which are its `itself`; its
`serves`, `/loft.*/*`, is `loft-everything`, a role of Loft's bound to its
holder, so that the roles it writes are grants it may make; and roster's `app-administrator`, bound
for Loft, is how it writes, widens and binds them. `--administer` names
nobody in this process, and beside it whom the operator names -- the docs
say the tenant's `admin` -- who then holds every method a role of Loft's may
hold and binds Loft's roles at roster. The key allows
`identity.AgentMethods`, the role and binding verbs among them. Every role
Loft writes says `app`. Installing again gives the tenant the releases it has
not had and nothing else, so what a tenant took out of `loft-app` stays out:
an operator does it before each upgrade, from the new build's file
(`docs/dev/identity.md`), and in this process Loft does it as it first asks.
A key does not follow; the install says which falls short, and the line that
mints one that does not.

Through roster's issuer instead (`auth.sso`, `server/sso`), Loft's relying
party is payday's `authoidc.Page` (D94): `GET /oidc/login?with=<connection>`
sends the browser to Hydra naming the button's connection, `GET
/oidc/callback` exchanges the code and mints the same session for the member
`sub` names -- refusing anybody the tenant does not have or binds no role of
Loft's -- keeping the ID token beside it (`Session.held`) for `POST
/oidc/logout` to hand back as `id_token_hint`. The round trip is in a sealed
cookie of the browser's, so nothing is held here for a sign-in begun and
never finished, and the sign-out is refused from any origin but this one.
`GET /sso` is what the sign-in page draws. `auth.sso_only` answers `POST
/session` with 403. Go tests sign in through payday's
`auth/authoidc/oidctest`, an issuer that holds a relying party to what it has
to send; the browser tests through `internal/oidctest`, served by its
`cmd/oidctest` in a process of its own. There are no terms to agree to: the service's terms are the
portal's (D84).

There are no invitations (D87): somebody roster has is a member from the
first time they sign in, and nothing is left to tell them. Mail is
`app.mail`, SMTP, for the notices somebody is told by mail as well, and
nothing is mailed when it names no server.

The embedded roster has no screens: on it `loft holder add|password` make
people members and set their passwords, as `init --demo` makes its people
(`tenancy.Members.Admit`); on an external one they are refused, and are done
at roster. Ending a membership (pseudonymize) never touches the holder at
roster, and destroying the workspace does not either: its
people are the tenant's. A member a restore put back whom this deployment's
roster does not have is made there by `loft identity link` (by the
identifier they have here), unless roster erased somebody by it, which link
says and makes nobody. A link that ends between somebody's row and their
password leaves them there with no way in, and the next one gives it to them
(`identity.Store.Adopt`).
`auth.Plain` is wired only in `wasm/main.go`, the Loft that runs in a page for Nox Studio (D97), and never in what `serve` runs; tests mint a session with `Server.Sessions.Mint`,
naming the member, and send its cookie -- the member bound a role at roster
(`Identity.Bind`, after `Identity.WriteRoles`), or every call is refused --
and set `c.Auth.Roster.Db` to a
`pdtest.DB` of its own -- the default is a file -- and `c.Auth.Roster.Tenant`
to the workspace they put up. Another workspace in the database -- one
`tenant import` put back -- is walled off as ever, and nobody signs in to it
(`cli.Elsewhere` puts one up for a test).

## A workspace's end

A workspace is closed by an operator (`loft tenant close`, at the entry
point), or by the deployment when a member leaving left nobody in it --
never by anybody in it, its owner neither (D83) -- and closing destroys
nothing: `cmd.Resolver` refuses every call into a closed workspace, whoever
makes it, with an `ErrorInfo` of reason `CLOSED` (`cmd.ErrorClosed`), and the
page draws a notice that says to ask the operator. Restoring it and taking
its data out are the operator's too (`loft tenant restore|export`): no role
Loft writes holds `TenantService.Close`, `Restore` or `Export`, so none at
roster may be given them, and the entry point alone serves them. Once
its restore window is over -- its own `restore_days` (D36), or
`app.workspaces.restore_within` -- and nothing holds it, `server/closing`
destroys it; its people and its address stay at roster, the tenant's (D85,
D86). Destroying retires
it unless the contract in force then says
`purge_floors` (payday#115): what the deployment's floors (`audit.min`,
`audit.by.<kind>.min`) are on stays in the trail until each has passed, and
the rest goes now; a purge takes that too. `loft tenant retire|purge` are the
same destruction by an operator's hand (`closing.Destroy`), and a deployment
that bills measures the workspace before either takes anything, as well as
that can be done (Billing, below). With floors and no
archive a retirement is refused before anything is taken
(`offboard.ErrNoArchive`), and the sweep leaves the workspace closed. A
retired workspace imported back under its identifiers -- one the trail keeps
the record of (`Policy.Retired`) -- is first taken back from the trail
(`Policy.Return`, in `loft tenant import`), or the trail would take what it
writes. A deployment that bills tells levyan each step --
closed, restored, destroyed (Billing, below) -- so a new way to close or
destroy a workspace goes through `Tx.closeWorkspace`, `restoreWorkspace` or
`closing.Destroy`, or levyan bills it as if it were open.

## Where a workspace is

A workspace says its own zone, currency and check-in rule (loft#144), and how
long it keeps its history and its access record and may be restored once
closed (`keep_days`, `access_keep_days`, `restore_days`, D36), its owner
through `TenantService.Configure` -- the one door, with its event; `Patch`
refuses them -- and the deployment's `app.locale` and `app.no_show_after`
answer while it says nothing. A window made shorter waits out
`app.retention.grace`, and `TenantService.Preview` says what a change takes,
and from when, before it is saved. What is kept is what is seen: there is no
view window. In the domain layer that is
`t.zone()`, `t.when(at)` and `t.settings()`: a date a person reads, a file's
dates, the day a count falls on, all in the workspace's zone, never a fixed
one. `PartyService.Me` answers what the server tells it in -- and `GET
/session`'s `workspace.timezone`, for what a closed one draws -- and the page
draws
and reads dates on that wall whatever the browser's zone (`localize`;
`fromInput` and never `new Date(v)` for an input, `wall`, `at` and `shift` for
a calendar's days). An amount is a whole number of its currency's minor unit
-- won for KRW, cents for USD (`internal/money`, and `money`/`amountIn` in
`ts/src/api.ts`) -- and a row keeps the currency it was priced in, so amounts
of two currencies are never added together.

## The terminal

Everything is an RPC, and every one of them is a command, `loft <schema
name> <verb>` (design 9.16, D75): payday's entity tree (`pdcmd`) at the root
beside the utilities, every other method of an entity's service beside its
verbs (`loft asset move`), and `loft call` by name. The verb is the RPC's
name; the only other words are `list`'s `ls`, `tenant`'s `workspace` and `ws`
and `tenant configure`'s `conf` and `config`, and the rows other commands
write are hidden and run by name (`cli/tree.go`, whose test holds the words).

Who a command is, is its **connection's**, kept by name in the client's file
(`LOFT_CLIENT_CONFIG`, `cli/connection.go`). A person's is asked of a running
deployment over the address a browser reaches it at (`cli/connect.go` speaks
Connect to the same transcoder the page does), signed in with `loft auth
login`, which with `logout` and `status` is roster's (`authcmd`, D98): what it
asks, says and exits with is written there and never again here, and what is
missing in it is roster's to add. Loft's is which deployment (`cli/auth.go`),
where that is kept, a file a connection beside the client's, and who the server
says it is (`PartyService.Me`). A call asks for its credential as it begins --
`LOFT_TOKEN`, a kept token, the sign-in renewed -- and it is sent over HTTPS or
to this machine alone. An operator's is the entry point's address
and where their key is (`env:`/`file:`, never the key), asked who it is
(`OperatorAuthService.Whoami`) before it is kept (`loft auth add --key`). A
command uses the connection `--connection` (or `--key` with `--url`, or `--url`
with `LOFT_TOKEN`, for the command alone)
names, else `LOFT_CONNECTION` (or `LOFT_ADMIN_KEY`), else the one `loft auth
switch` chose; a call of the other kind is told which connection it wants
(`operator.Own`, `operator.Table`). No command names a workspace: the
deployment serves one (D85). These commands read no server configuration. A
new feature is an RPC, so it is a command too -- and what is HTTP beside the
RPCs (`GET /session`) is the browser's, and reads no bearer.

A terminal may sign in narrowed (`loft auth login --allow METHOD`, D33): it
ends with a key of roster's that names those methods in full, which the gRPC
chain holds every call to, so whoever holds the key can do that much and no
more. `--allow read` is written out by the command line as every read each role
Loft ships holds (`policy.Reads`, from the generated services): roster refuses
a sign-in whole over one method its person does not hold. A pattern is refused
by roster: a key is given what one grant of its person's covers, and Loft's
roles name methods.

`loft mcp` is that terminal as an MCP server on stdin and stdout (`cli/mcp.go`,
D32): Claude Code or Claude Desktop starts it, and every tool is RPCs as the
person signed in, read again each call, through the same policy and wall. The
deployment does not know there is an assistant. A change is two tools (D33,
`cli/mcp_write.go`, `cli/mcp_more.go`): a `plan_*` reads what it names and answers, in names, what
would happen and a token, changing nothing; `apply` takes the token and that
sentence word for word -- so the client's prompt before it shows what it does
-- and makes the call, with the op the plan minted. Who may is the policy
table's and the domain's, at apply; a narrowed sign-in is told at the plan. A
tool
answers with the names a person reads beside the ids other tools take, and
never a person's email or phone: what it answers goes to the assistant's
provider. A person's words -- a reason, a memo -- it answers as the page shows
them, read through the same RPCs, and so on the access record as the person's
read (D56). Its tests run the command over pipes with the SDK's client
(`cli/mcp_test.go`).

## Background work

What `cmd/serve.go` appends to `s.Spin` runs under `spin.lease` (payday#54):
every loop in **one** process of the deployment, but the ones marked
`spin.InEveryProcess` -- a process's own work, as the roster stream that drops
its cached answers is. So a loop has a name of its own (`spinEvery("loft.…",
…)`, `spin.Called`): `spin.Run` refuses an unnamed one before anything starts.
Hand over a `spin.Spinner`, never a thing with a `Run` method -- anything else
in the list is skipped without a word. A lease is at most one at a time but for
a moment around a failover, not exactly once: a loop is still safe run twice.

## Billing

What a workspace holds is measured by Loft, from its own tables, and handed to
levyan, the billing service (levyan#14, payday#186, design 7, D59); Loft
writes no rows for a bill. The meters are declared in `proto/loft/meter.proto`
-- `loft.assets.active`, `loft.attachments.bytes`, `loft.members` -- which
`pd gen` holds to the entities and turns into `pd.Meters`, and one a
declaration cannot say is Go beside them: `retention.Meter`,
`loft.history.retention_days`, the keep window in force as
`TenantService.Preview` reads it, 0 for forever. A key is chosen once, since it
is what levyan prices: a meter that comes to count something else is a new
key. `Asset.status` is a string, which `pd gen` holds no value of to anything,
so renaming `disposed` or `lost` is a meter that counts it again without a
word.

`cmd.Build` makes `s.Meters`, payday's `meter.Reader`, only when
`app.billing.levyan` names levyan, and appends it to `s.Spin`
(`payday.meter.read`, under the lease: at start and every midnight UTC); unset,
nothing is measured and nothing dials. `pd doctor` reads the wiring off the
syntax, so the literal stays where it is bound and spun. Its sink is
`server/levyan`, over levyan's own API module
(`levyan.v1.MeteringService/Record`, the product key as
`authorization: Bearer lvk_…`, a deadline on each call, TLS unless
`insecure`): a call that failed is an error, and the reader hands the same
readings over again; a reading levyan refused is logged and not resent. The
key is said nowhere. Tests bill to `internal/levyantest`.

Whatever destroys a workspace measures it first, as well as that can be done
and no more (Claude's rule, in place of the first one, that a workspace not
measured was not destroyed): a destruction is the law's and waits for no
billing service. `closing.Destroy`, which the sweep and `loft tenant
retire|purge` both go through, reads its meters (`Closing.Meters`) after the
holds are asked and before anything is taken, as the workspace's final
reading. One that cannot be made or handed over is a warning naming the
workspace and why, and the workspace destroyed all the same -- levyan bills
it by its last daily reading (its `usage.Hold`) -- and
`Destroyed.Unmeasured`, which the command says in a line. A dry run measures
nothing. A closed workspace is measured through its restore window like any
other; that levyan stops billing it at its closing is the lifecycle events'
to say: levyan bills none of the time it is closed, and nothing after it is
destroyed, as it is told (below). Flows (bytes sent and the like) are not
built yet.

What levyan grants each workspace is copied into this database (payday#185,
design 7.5, D60): `entitlements: {domain: 50}` in `proto/loft/meter.proto`,
kept by payday's `entitle.Follower` from levyan's `payday.GrantService` over
the same connection (`levyan.Client.Grants`, keepalive), under the lease
(`payday.entitle.follow`), built in `cmd.Build` beside the reader and only
when `app.billing.levyan` names levyan. The one key read is
`loft.restricted`: **on restricts, and no grant restricts nothing** -- a gap in
levyan never locks a workspace (levyan's design 13). A restricted workspace
may not grow what it is billed for; what that is, is one table,
`domain.Grows` -- methods, refused as an operation begins (`Tx.begin`, after
`past.Begin`, so a copy of an operation that happened answers as it did),
and cases the domain layer sees grow inside a method that does more
(`domain.GrowsAssetBack`, `GrowsKeptLonger`, `GrowsReceivedAssets`) -- read with
`entitle.Has` on the write's driver (`domain.Deps.Entitlements`, nil when
nothing bills) and refused `FailedPrecondition` with an
`errdetails.ErrorInfo` of reason `RESTRICTED`. That is the owner's first
stage of two (levyan#1's question 3, answered 2026-11-01: after the grace,
the day's work goes on and nothing grows); what growing is, that table, is
Claude's. A method gRPC does not name -- a sweep -- is not refused, nor an
operator's call at the entry point (`operator.From`, D83): `loft holder add`
included, which is the operator's door and not a workspace's. A new RPC that
adds to a meter goes in the table, or it is a way around the restriction.

The second stage is `loft.readonly` (design 7.10, D64): sixty days after an
invoice billing the workspace first failed to be charged, or after it last
had a payer, levyan makes it read-only until it is paid for. Its table is
the other way round: what a read-only workspace **still does**,
`domain.ReadOnlyAllows` -- what levyan's `docs/apps.md` (3, "제한의 두 단계")
says an app takes of one: reading, taking its data out, paying, its members
leaving -- closing is the operator's (D83), and in no row of it -- and a
person's own notices, read and kept off their mail (`domain.Own`, D67) --
each with why, and every other write is refused. Keep it matching that chapter. Refused as
its operation begins (`Tx.begin`, `Tx.held`: read-only first, then
`Grows`), and, for a write that begins none, as the domain layer's
transaction a caller's method opened would commit (`Deps.run`); the
generated Erases a role is given are served in one (`domain.passing`).
`FailedPrecondition` with an `ErrorInfo` of reason `READONLY`, and
`PartyService.Me`'s `readonly` is what the banner reads, with levyan's
`date_readonly` (`BillingPayer`, `BillingDunning`) for when, to whoever reads
who pays. **A new write RPC is refused by a read-only workspace until that
table says why it is not, and a new read goes in it as `domain.Reads`**:
`server/domain/readonly_test.go` walks every method a role may be given
(`policy.Named`) and fails a
method that is neither in it nor served by this layer in a transaction of
its own, read off the layer's source. The doors that are no RPC -- a
file's download, signing in -- read or are a person's, and are not
refused. Nor is an
operator's call at the entry point, which writes as the deployment: `Tx.writing`
and `Tx.growing` read the operator from the context (`operator.From`), so an
unpaid workspace is still closed and restored there (D83).

What the deployment's own work tells a read-only workspace is a table too
(design 7.13, D67): `domain.ReadOnlyTells`, every kind of notice a sweep
sends, told while it is read-only (`TellsStill`: what became of a booking) or
held back -- written nowhere, in the app or by mail -- and told once it
writes again (`TellsOnceWritable`: what asks somebody to act by a time, a
return, a booking to settle, the work). The sweeps' changes go on as ever:
holds run out, loans go late. `Tx.notify` holds a notice back, and each
sweep tells what is so once the workspace writes again, once: a reminder is
asked again every pass (`noticed` never saw what was held back), and a loan
found late that no notice since its due told is told then, with what its
being late did to bookings (`Tx.lateUntold`, `Tx.retellLate`). A kind a
sweep is given goes in the table, or `server/domain/readonly_notice_test.go`,
which reads the sweeps' source, fails.

Holding back is the sweeps' alone (design 7.14, D68): `Tx.sweeping` marks the
transaction, and an operator's command writes its notices whatever their
kind. A closed workspace is swept by nothing -- `Sweeper.Pass` reads the open
ones, and each sweep asks again in its own transaction (`Tx.closed`) -- and
`Tx.notify` writes no notice into one, whoever asks, and logs that it did
not. A release or an expiry while read-only says why in its notice.

What nobody could take up is an expiry and no no-show (design 7.15, D70,
D71). While read-only, the sweeps write it as `reservation.expire` with
`ReservationReleased.workspace` `readonly` (`from: confirmed` for a booking
let go), and utilization does not count `expired`. What came due while a
workspace was closed is let go of by its restore (`restoreWorkspace`,
`Tx.closedPast`, `Tx.expireClosed`), in the restore's transaction, as its
children with `workspace: closed`, telling nobody, and the restore says how
many (`WorkspaceRestored.expired`). Equipment nobody picked up where nobody is
held to it (`no_show_minutes < 0`) expires at its end. From launch a field
one of these needs ships a release before anything writes it, so that the
oldest build a deployment runs (CI's `OLDEST`, which follows staging) reads
it.

Who pays for a workspace is levyan's, and who made one or left it is the
portal's to tell it (design 7.6, D84): nothing here tells levyan of anybody.

How a workspace is paid for is levyan's, and Loft asks and shows, storing
nothing of it (design 7.9, D63): `loft.PaymentService` (`proto/loft/payment.proto`,
`server/payment`), the one service that is no entity's, registered beside
the stack. It is the workspace's four -- `GetPayer`, `GetUsage`,
`ListStatements` (admin), `Offer` (owner) -- which ask about the caller's
workspace alone, as the product. What a payer does with what it pays with --
billing accounts, the checkout, answering an offer, invoices -- is the
portal's, relayed to levyan's `PayerService` as the payer there, and nothing
here asks it or links to it (#326, D81): the page says what the payer is to
do and sends whoever runs the workspace to settings › 결제. The messages are
levyan's API's copied number for number (`Billing*`), moved by marshalling,
and `server/payment`'s test holds every field to levyan's: bump
`github.com/lesomnus/levyan/api`, run it, and mirror what moved. The page's
side is settings › 결제 (`ts/src/pages/settings/billing.tsx`), and the banner reads
`PartyService.Me`'s `restricted` and `readonly` -- the copy -- for every
member, and `GetPayer` (payerless, `dunning`, `collection`) for whoever runs
it. The browser tests bill to `internal/levyantest` served by its command
(`ts/e2e/levyan.sh`), told what to say on its control address -- what a
payer did where a payer pays among it.

What levyan's operator gives a workspace -- an allowance, a pool, credit
(levyan#43, design 7.11, D65) -- settings › 결제 shows and nothing here
grants: `GetUsage`'s allowances and pools and each line's `allowance` and
`pooled`, and `GetPayer`'s credit. A quantity is levyan's decimal, exact to
six digits: read exactly, and shown to one digit after the point. The
workspace's statements (`ListStatements`) are its administrators', under
settings › 결제.

What became of a workspace Loft tells levyan (design 7.8, D62), by
`levyan.v1.WorkspaceService`, written as a `LevyanNotice` (domain 51,
global, `trail: off`) in the transaction of the change and told by
`levyan.Teller` (`loft.levyan.notices`, under the lease), a workspace's in
the order they happened, a levyan that is down holding nothing up. A notice
told is kept, marked `date_told`. `close` and `restore` are written by
`Tx.closeWorkspace` and `restoreWorkspace` in their transaction
(`domain.Deps.Closings`) whoever closes it -- an operator, the deployment
when nobody is left -- of the moment it happened; and `destroy`, written by
`closing.Destroy` once its final reading is handed over, whatever became of
that, and before anything is taken: at a moment after the reading, once of a
workspace. A dry run writes nothing.
levyan refusing one is marked told with what it said, logged, and not told
again: a workspace it heard nothing of (NotFound) is one nobody told it
arrived, which it bills nobody for, and anything else a fault of Loft's. The
loop's first pass in a process also writes, once, the `workspace.close` and
`workspace.restore` events still kept (the mark `past`), and as every pass
starts, every workspace closed now. A workspace destroyed while nothing was
told levyan is told nothing after: nothing of it is left to say so (D86).

## What may be called

What somebody may call is what the roles roster binds them hold (D89): Loft
keeps no role. The gate asks roster's `reach` of every call
(`policy.Policy`, `reach.Holders.May`), about the caller and never their
role, so a tenant renames, splits and narrows its roles at roster without
Loft noticing. The answer is kept for `standing.HeldTtl` and dropped as
roster's sync stream speaks of the person (`Reach().Follower`, every
process, an external roster only).

`server/policy` is what the five roles Loft writes at roster start with
(`policy.Roles`: `loft-owner`, `loft-admin`, `loft-manager`, `loft-member`,
`loft-auditor`), written out a method a line in
`server/policy/testdata/roles.txt` (`go test ./server/policy -update`, and
read the diff). `loft init` writes them (`identity.Store.WriteRoles`; a role
the tenant has already is the tenant's) and binds the first owner. A method
no role starts with is refused before roster is asked -- which is also what
keeps callers off the history rows only the domain layer writes, and off
`closed` ones nobody has decided to give -- so **a new RPC is closed until a
role in `policy.go` holds it**.

A tenant's roles were written by the release that ran `loft init`, and a role
at roster is the tenant's from then: a method a later release gives a role
reaches it only as that release's addition (D90, #327's decision 33). Every
addition is a release in the ledger, `server/policy/releases/NNNN.txt`, which
`go test ./server/policy -update` writes from what the roles hold and no
release gave -- read it beside `roles.txt`, say in its first line what it is
for, and **never edit one that shipped**: a tenant recorded at it has had it.
The workspace records the release its roles have had (`Tenant.roles_release`),
and `serve` gives them what each release since added, as it starts and every
hour (`loft.roles`, `tenancy.Roles.Widen`), never what the roles hold by then
-- that would give back what the tenant took out of one -- and says in the log
what it gave each role, and once the release it took a workspace that
recorded none as having. `loft role widen` is the same, said first and asked
for now. Nothing here takes a method from a
role: a role holding less than its releases gave fails the test, and is a
decision about the tenants' roles to make, not a line to write.

What is finer than one method -- the same act over somebody else's -- is a
method of `PermissionService` (`proto/loft/permission.proto`), which
nothing serves: a role holds it as any other, and the domain asks
(`Tx.may`, `mayTo`). Never ask which role somebody holds, nor compare a
role's name: ask whether they may call the method that does it, and tell
whoever may act on something by the method that acts (`Tx.notifyWhoMay`).
The page draws its menus and buttons from `PartyService.Me`'s `methods` the
same way (`useCatalog().may`). Somebody roster binds no role of Loft's --
who may not call `PartyService.Me` -- is refused at sign-in
(`tenancy.ErrNoRole`).

## The domain layer

`server/domain` sits **above** the gate, completes the generated verbs
(`Asset.Add`, `Reservation.Add`, ...) and adds the rest. An operation is one
transaction (`Domain.tx`), records an `Event`, and writes the time rows with the
state they describe.

Events and an asset's facts are **payday's past** (payday#151): its `past`
package writes them, and nothing else may -- the Audit layer refuses an
Event or a Fact written by hand, through every stack. `Tx.begin` is
`past.Begin` with the operation's kind and its kind's message
(`proto/loft/past.proto`), a fact is `t.op.Set` (or `addFact`, by the keys
Loft says them under), and what an asset was at a moment is
`past.StateAt` (`Tx.factsAt`).

**A kind has a message of its own**, named for what happened (`asset.move`
an `AssetMoved`), **unless it holds substantially what another kind of its
domain holds**: the same fields, or one's and a field or two more when the
two are one change -- a variant of it (`stock.receive`, `.consume` and
`.adjust` hold one `StockChanged`) or the thing written again (`type.add`
and `.update` one `AssetTypeSaved`). Then they share a message named for
the change they share, which lists beside it the fields each kind uses; a
kind leaves the rest empty. A kind that undoes another, or is another change
holding much the same, keeps its own. **Every field is its domain's**: the
head of `past.proto` has each domain's table, and a message takes its
fields from it under the same name and number, of the same type, with the
same meaning -- a new field takes the table's next number and goes in the
table. `pd gen` refuses a name with two numbers in a domain, and
`server/domain/uses_test.go` holds every message to its table, every table
field to a message, and every event a test records to what its kind uses.

An event keeps **no sentence**: it is said when it is read
(`server/domain/say.go`, `Sentences`, a sentence for each kind with
`past.SayKind`), in the workspace's zone, its people named as they are
called then (`who`, by identifier) -- so a message holds a person by
identifier only, and never anything of theirs. A new kind is a message (or
a kind of a shared one) and a sentence in `say.go`
(`TestEveryKindIsSaidInKorean`). From launch it, a field, or a message
**ships one release before anything writes it**, so that the build before
can read its rows, and `proto/loft/payday/past.lock` only grows: a message,
a field, a JSON name or a kind removed or changed, or a kind moved to
another message, is a row that no longer reads, and `pd gen` refuses it.
Until launch such a change moves the epoch, and the lock is written afresh:
delete it, and `pd gen` writes it from the schema (first 2026-11-09).
`reason` is a person's words, and personal; what Loft says itself goes in
the message and its sentence.
A person forgotten (`Tx.forget`) has the trail's
rows blanked in the operation's transaction and the archive's half owed there
(payday#133); the operation that began the transaction pays it after its
commit (`Deps.Pay`), the trail's next pass pays what that could not, and `loft
trail owed` says what is left. Read `server/domain/domain.go` first. Its tests
(`go test ./server/domain`) go through the whole stack; set `PDTEST_POSTGRES` to
run them on PostgreSQL.

**An event's reason is taken out** when a person's request to erase what it
says of them points at it (`past.Redact`, `server/domain/redact.go`): the act
is an `event.redact` whose reason is the request's reference, the trail's
`payday.past.redact`, and the access record of what it read. Not out of the
event named alone: out of every event of its operation that says the same --
a part copies its operation's reason, and the act has a child for each (D49,
`domain.Copies`) -- out of every notice told in those words
(`reservation.decided`; D51, `domain.ToldWhy`, `domain.Told`), and out of
every row that keeps them as its own (a hand-over's memo, a scan's note, a
review's findings, why a workspace was closed; D56, `domain.KeptWhy`,
`domain.Kept`), patched through the servers so that the trail and the access
record say the act wrote it. All are found by the database comparing the
words where they are kept, never by reading them; mail already sent stays
said. A notice whose words are somebody's is of a kind in `ToldWhy`, and a
row's field that keeps a reason is in `KeptWhy` and declared personal, or
every domain test that writes one fails at its end. No role is given `EventService.Redact` yet (`closed` in
`server/policy`, so no role at roster opens it either: the owner decides who); the operator does it with `loft
event redact`, on the workspace's word.

**A write through ent is not on the trail**, and `loft trail rows` then finds
the row -- a write past the servers is what it is there to find (payday#108).
Write through the servers. Where a write cannot be one -- a claim on a
condition, a restore -- put it on the trail as the act it is, in the same
transaction: `pd.Record` with `Deps.Audit`, as the mailer and `tenant import`
do. A kind no server writes says in its schema how its writes reach the trail
(`payday.entity`'s `trail`): `recorded`, and each write is recorded -- a
terminal's sign-in -- or `off: {why: ...}`, and it is not
checked -- a session, the tree lock. `pd gen` refuses one that says neither.
Whether a kind has RPCs is a separate question, about its API. An UPDATE that
changes nothing, to take a row's lock, is fine.

## Who saw whose data

Every call that carries somebody's personal data is a row of payday's access
record (loft#136, payday#111), read off what the schema declares `personal`:
a new RPC is recorded without a line. A person's own words are personal as a
reason is -- a memo, a note, what a review found -- and what a thing or a
document is called is not (design 8.2, D56): a field of free text a person
writes says which, and `pd doctor` asks of each on a kind that holds people. What no declaration sees -- a name
a sentence says (`who`, `say.go`), a column of a CSV, a name put in a mail --
says `access.Saw` in the call that shows it. A download, which hands people's
data out to be kept elsewhere, is in `cmd.Downloads` -- or, at the entry
point, `operator.Downloads`, the workspace's export among them
(`TenantService.Export`, which says whose data it carries before its first
message leaves): it says what it is for in
`payday-reason-bin` -- base64, as every `-bin` key is -- or is refused. A file
that names nobody is no download, and is a method of its own
(`AssetService.Form`).

The workspace's administrators and auditors review it a month at a time
(settings › 접속기록): `AccessService.Review` reads a stretch out -- each
row's address and reason unmarshalled, the people it names by their names now,
which is itself on the record -- and an `AccessReview`, written by the domain's
`Add` and never changed, says who looked over which stretch and what it held.
An operator reads the deployment's with `loft access list` and `loft access-review list`, ids only.

## Search

Search is OpenSearch with nori, for a deployment whose `search:` block --
payday's (`config.SearchConfig`) -- names an engine (D31, D93, loft#83); one
that names none asks the database (`internal/search`), which reads the
tenant's rows with no index -- pg_bigm is gone, and the database's search is
not made faster. The index is payday's: the schema says what an asset, a
type, a model and a party are found by (`search: {fields: [...]}`), payday's
queue (`proto/loft/search.proto`) is written in the transaction of every
write to one (`pd.SearchRecorder`), and payday's loop
(`search.Indexer`, `payday.search.index`) writes it to the engine and makes
the index again when there is none or none of this build's shape. A purge
and a restore go past the recorders, so each writes its own line
(`offboard.Deployment.Unindex`, `Reindex`: `pd.SearchTenantErased`,
`pd.SearchTenantRestored`). A call's own writes are in the index before it
answers (`search.Fresh`, in the gRPC chain): save and search finds it;
anything else is the loop's, a second or so later. The engine and every one
of these are made from the `search:` block in one place, `pd.NewSearcher`
(`Server.Searcher`, `cmd/serve.go`): its `Recorder()`, `Loops(lease)`,
`Unary()` and `Engine()` -- not wired piece by piece, which `pd doctor`
refuses for an app with a queue. The engine is payday's
OpenSearch adapter (`searchopensearch`, imported in `cli/driver.go`);
`every_word` is Loft's to set (`Config.SearchEngine`), never a
deployment's, and `force_refresh` Loft's default -- a write refreshed at
once, for the person waiting on a save -- which a deployment may say
otherwise.

What is Loft's is the three searches (`server/domain/engine.go`):
`AssetService.Search`, `PartyService.Search` and `ItemModelService.Search`
with text ask the engine (`Deps.Finder`) for each of the first five words,
a name by its words and a code, tag or serial in part, at most 5,000
candidates a word and type; join what a row borrows a name from -- its
type, its model, who has it, a person's team -- in one statement on the
database, so a rename makes one document again; rank, and read what they
found through the wall in that order. A search with filters only, or a
deployment with no engine, is the database's. A text shorter than two
letters of Hangul, Han or kana, or three of anything else, is refused on
both (`internal/search.Enough`; the page's `searchable` is the same rule).
The index is a copy: it is never asked who may see what, and holds no
person's email or phone. `loft search status|reindex|remove|analyze` are
payday's indexer as an operator asks it.

A test that needs a cluster takes `internal/opensearchtest.Config(t)`
(`PDTEST_OPENSEARCH`, and `PDTEST_OPENSEARCH_CA` for TLS) and skips without
one, and makes the index with `opensearchtest.Made`. CI's `opensearch` job
runs every such package on `deploy/opensearch` with the security plugin on,
signed in with the role `docs/dev/search.md` gives an operator -- a call
that needs more than that role fails there.

## Reference

- `README.md` — what it is and how to try it; `docs/guide/` for each person who
  uses it, `docs/dev/` by topic, `docs/runbook/` for operators -- in Korean
- `design.md`, `plan.md` — the design and the plan; `report.md` — what the
  prototype decided and why
- <https://github.com/lesomnus/payday/tree/main/docs> — the guides and the
  references behind them
