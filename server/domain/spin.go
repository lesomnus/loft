package domain

import (
	"context"
	"fmt"
	"log/slog"
	"slices"
	"time"
	"uuid"

	"github.com/lesomnus/otx/log"
	"github.com/lesomnus/payday/frame"
	"github.com/lesomnus/payday/past"
	"github.com/lesomnus/payday/pdid"
	"github.com/lesomnus/payday/spin"
	"github.com/lesomnus/z"
	"github.com/protobuf-orm/ent/dialect"
	"github.com/protobuf-orm/ent/dialect/sql"
	"google.golang.org/protobuf/proto"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/internal/ent"
	"github.com/lesomnus/loft/internal/ent/allocation"
	"github.com/lesomnus/loft/internal/ent/asset"
	"github.com/lesomnus/loft/internal/ent/custody"
	"github.com/lesomnus/loft/internal/ent/custodyline"
	"github.com/lesomnus/loft/internal/ent/notification"
	"github.com/lesomnus/loft/internal/ent/party"
	"github.com/lesomnus/loft/internal/ent/predicate"
	"github.com/lesomnus/loft/internal/ent/reservation"
	"github.com/lesomnus/loft/internal/ent/reservationitem"
	enttenant "github.com/lesomnus/loft/internal/ent/tenant"
	"github.com/lesomnus/loft/internal/ent/workorder"
)

// Sweeper is the deployment's own work in every tenant: what happens because
// time passed rather than because somebody asked (design 9.10) -- a hold that
// ran out, a room nobody came to, a loan that is late.
//
// It runs on the ungated stack, as nobody: its events have no actor, which is
// how the history tells "the system released it" from "somebody did". Every
// query it makes is narrowed to the tenant it is in by hand, as the domain's
// own reads are.
type Sweeper struct {
	Server app.Server
	Drv    dialect.Driver
	Deps   *Deps

	// Every is the wait between passes.
	Every time.Duration
}

var _ spin.Spinner = Sweeper{}

func (w Sweeper) SpinName() string { return "loft.sweep" }

func (w Sweeper) Spin(ctx context.Context) error {
	every := w.Every
	if every <= 0 {
		every = time.Minute
	}
	return spin.Every(every, w.Pass).Spin(ctx)
}

type sweep struct {
	name string
	f    func(t *Tx) error
}

var sweeps = []sweep{
	{"holds", sweepHolds},
	{"requests", sweepRequests},
	{"no-shows", sweepNoShows},
	{"finished", sweepFinished},
	{"kits", sweepKits},
	{"loans", sweepLoans},
	{"work", sweepWork},
}

// Pass runs every sweep in every tenant once. One that fails is logged and the
// rest go on: a tenant whose data trips a sweep is not a reason to stop the
// others, nor the server.
//
// A closed workspace is not swept (D68): nobody there may read what a sweep
// would tell them, or act on it, and nothing of it moves while it is closed.
// Once it is restored the next pass does what the time passed meanwhile did,
// of what is so then, as a read-only workspace's is told once it writes
// again (D67) -- a hold that ran out lets go, a request that began expires,
// a loan past its due is found late, once, and told -- each once (design
// 7.14). One closed since the pass read which are open is not swept either
// ([Tx.sweeping]).
func (w Sweeper) Pass(ctx context.Context) error {
	db := ent.NewClient(ent.Driver(w.Drv))
	tenants, err := db.Tenant.Query().Where(enttenant.DateClosedIsNil()).Ids(ctx)
	if err != nil {
		log.From(ctx).WarnContext(ctx, "sweep: tenants", slog.Any("err", err))
		return nil
	}
	for _, k := range tenants {
		tenant := pdid.Id(k)
		fctx := frame.Into(ctx, frame.New(pdid.Nil, tenant, frame.Grant{}).WithScope(frame.Only(tenant)))
		for _, s := range sweeps {
			if ctx.Err() != nil {
				return nil
			}
			if err := w.Deps.System(fctx, w.Server, w.Drv, tenant, func(t *Tx) error { return t.sweeping(s.f) }); err != nil {
				log.From(ctx).WarnContext(ctx, "sweep",
					slog.String("sweep", s.name),
					slog.String("tenant", tenant.String()),
					slog.Any("err", err))
			}
		}
	}
	return nil
}

// sweeping runs sweep `f` in this transaction, as the sweeps' own: one whose
// notices a read-only workspace is not told then are held back, which the
// sweeps tell once it writes again ([Tx.notify], [ReadOnlyTells]). And none
// at all of a workspace closed since the pass read which are open: what is
// closed is not swept (D68).
func (t *Tx) sweeping(f func(t *Tx) error) error {
	closed, err := t.closed()
	if err != nil || closed {
		return err
	}
	t.shared.sweep = true
	return f(t)
}

// closeReservation moves a reservation to a state that takes no time -- if it
// is still what the sweep found it to be once this holds it
// ([Tx.lockReservations]): a check-in, a confirm or a pickup that went first is
// not undone by a sweep that read the reservation before it. It answers whether
// it did.
func (t *Tx) closeReservation(r *ent.Reservation, to, kind string, said proto.Message) (bool, error) {
	id := pdid.Id(r.Id)
	if err := t.lockReservations(id); err != nil {
		return false, err
	}
	now, err := t.db.Reservation.Query().Where(reservation.Id(r.Id), reservation.TenantId(t.tenant.Uuid())).Only(t.ctx)
	if err != nil {
		return false, err
	}
	if now.Status != r.Status {
		return false, nil
	}
	if err := t.begin(nil, kind, id, t.now, "", said); err != nil {
		return false, err
	}
	return true, t.release(id, to)
}

// release moves reservation `id`, which this holds ([Tx.lockReservations]),
// to `to`, a state that takes no time, and lets go of what it held -- to
// whatever waits for it then ([Tx.settleAllocations]). Its event is the
// caller's to have recorded, and what this writes points at it.
func (t *Tx) release(id pdid.Id, to string) error {
	if err := t.lockAllocations(id); err != nil {
		return err
	}
	if _, err := t.next.Reservation().Patch(t.ctx, app.ReservationPatchRequest_builder{
		Ref:              app.ReservationRef_builder{Id: id.Bytes()}.Build(),
		Status:           z.Ptr(to),
		DateExpiredNull:  z.Ptr(true),
		DateUpdatedForce: z.Ptr(true),
	}.Build()); err != nil {
		return err
	}
	return t.settleAllocations(id, to)
}

// What a workspace was as the deployment let a reservation go, when that is
// why nobody took it up in time (`ReservationReleased.workspace`, D68):
// nobody could confirm a hold, decide a request, or check in to or pick up
// what was booked, so it was nobody's doing -- and a confirmed one is no
// no-show, but expired (`from: confirmed`) (design 7.14). Written by the
// sweeps while the workspace is read-only ([Tx.while]), and by its restore of
// what passed its time while it was closed ([Tx.closedPast], design 7.15,
// D70).
const (
	whileReadOnly = "readonly"
	whileClosed   = "closed"
)

// while is what the workspace is as a sweep lets go of what nobody took up,
// when that is why nobody did: read-only, which takes no confirm, decision,
// check-in or pickup (D64) -- and nothing while it writes. What it is, is
// asked of the copy of what levyan grants once for the transaction
// ([Tx.readonly]). A closed one is swept by nothing ([Tx.sweeping]).
func (t *Tx) while() (string, error) {
	quiet, err := t.readonly()
	if err != nil || !quiet {
		return "", err
	}
	return whileReadOnly, nil
}

// sweepHolds lets go of holds nobody confirmed in time -- and, while the
// workspace is read-only and takes no confirm (D64), says that nobody could
// (D70).
func sweepHolds(t *Tx) error {
	rs, err := t.db.Reservation.Query().Where(
		reservation.TenantId(t.tenant.Uuid()),
		reservation.Status(resHeld),
		reservation.DateExpiredLT(t.now),
		reservation.DateErasedIsNil(),
	).Limit(200).All(t.ctx)
	if err != nil || len(rs) == 0 {
		return err
	}
	while, err := t.while()
	if err != nil {
		return err
	}
	for _, r := range rs {
		if _, err := t.closeReservation(r, resExpired, "reservation.expire", app.ReservationReleased_builder{
			Reservation: pdid.Id(r.Id).Bytes(),
			Name:        r.Name,
			From:        resHeld,
			Workspace:   while,
		}.Build()); err != nil {
			return err
		}
	}
	return nil
}

// sweepRequests ends requests nobody decided before they began: a manager can
// no longer say yes to time that has started.
//
// A read-only workspace takes no decision (D64): what expires then expires
// all the same -- its time began -- and says it was so, that nobody could
// decide it, rather than that nobody did (D68): in its notice, and in its
// event (D70).
func sweepRequests(t *Tx) error {
	rs, err := t.db.Reservation.Query().Where(
		reservation.TenantId(t.tenant.Uuid()),
		reservation.Status(resRequested),
		reservation.DateStartLT(t.now),
		reservation.DateErasedIsNil(),
	).Limit(200).All(t.ctx)
	if err != nil || len(rs) == 0 {
		return err
	}
	while, err := t.while()
	if err != nil {
		return err
	}
	quiet := while == whileReadOnly
	for _, r := range rs {
		closed, err := t.closeReservation(r, resExpired, "reservation.expire", app.ReservationReleased_builder{
			Reservation: pdid.Id(r.Id).Bytes(),
			Name:        r.Name,
			From:        resRequested,
			Workspace:   while,
		}.Build())
		if err != nil {
			return err
		}
		if !closed {
			continue
		}
		body := "시작 전까지 승인되지 않아 예약이 만료되었습니다"
		if quiet {
			body = "워크스페이스가 읽기 전용이라 시작 전까지 승인할 수 없어 예약이 만료되었습니다"
		}
		if err := t.notifyParty(r.PartyId, "reservation.expired", "예약 만료: "+r.Name, body, pdid.Id(r.Id), "/reservations"); err != nil {
			return err
		}
	}
	return nil
}

// spacesOnly answers whether everything a reservation takes is a space, which
// is what is checked into rather than picked up.
func (t *Tx) spacesOnly(rid uuid.UUID) (bool, error) {
	items, err := t.db.ReservationItem.Query().Where(reservationitem.TenantId(t.tenant.Uuid()), reservationitem.ReservationId(rid)).All(t.ctx)
	if err != nil {
		return false, err
	}
	if len(items) == 0 {
		return false, nil
	}
	ids := []uuid.UUID{}
	for _, it := range items {
		ids = append(ids, it.ResourceId)
	}
	n, err := t.db.Asset.Query().Where(asset.TenantId(t.tenant.Uuid()), asset.IdIn(ids...), asset.KindNEQ("space")).Count(t.ctx)
	return n == 0, err
}

// spacesOnlyOf answers [Tx.spacesOnly] of every reservation of rs at once,
// as it would of each: two queries for a page of them rather than two for
// every one.
func (t *Tx) spacesOnlyOf(rs []*ent.Reservation) (map[uuid.UUID]bool, error) {
	out := make(map[uuid.UUID]bool, len(rs))
	if len(rs) == 0 {
		return out, nil
	}
	rids := make([]uuid.UUID, len(rs))
	for i, r := range rs {
		rids[i] = r.Id
	}
	items, err := t.db.ReservationItem.Query().Where(reservationitem.TenantId(t.tenant.Uuid()), reservationitem.ReservationIdIn(rids...)).All(t.ctx)
	if err != nil {
		return nil, err
	}
	held := map[uuid.UUID][]uuid.UUID{}
	ids := []uuid.UUID{}
	for _, it := range items {
		held[it.ReservationId] = append(held[it.ReservationId], it.ResourceId)
		ids = append(ids, it.ResourceId)
	}
	other := map[uuid.UUID]bool{}
	if len(ids) > 0 {
		vs, err := t.db.Asset.Query().Where(asset.TenantId(t.tenant.Uuid()), asset.IdIn(ids...), asset.KindNEQ("space")).Ids(t.ctx)
		if err != nil {
			return nil, err
		}
		for _, v := range vs {
			other[v] = true
		}
	}
	for _, r := range rs {
		only := len(held[r.Id]) > 0
		for _, v := range held[r.Id] {
			if other[v] {
				only = false
				break
			}
		}
		out[r.Id] = only
	}
	return out, nil
}

// sweepNoShows frees a room nobody checked into, once the grace is over, and
// equipment nobody picked up by the time it was due back (design 4).
//
// A read-only workspace takes no check-in and no pickup (D64): what is freed
// then is freed all the same -- the clock moves -- and says that nobody could
// take it up, rather than that nobody did (D68). It is no no-show: it
// expired, as a hold nobody could confirm does (`reservation.expire`, `from:
// confirmed`, `workspace: readonly`, D70), and what counts no-shows
// (`BookableService.Usage`) counts no expiry. Whose it is, is told so by a
// notice of an expiry, in the words it was told in before.
//
// It reads every one, a page after another in the order of their
// identifiers, as [sweepFinished] does (loft#398): equipment not picked up
// whose time is not over is passed over, and would otherwise fill the one
// page read every pass, with a room nobody came to behind it.
func sweepNoShows(t *Tx) error {
	grace := t.settings().noShow
	if grace <= 0 {
		return nil
	}
	var after *uuid.UUID
	for {
		q := t.db.Reservation.Query().Where(
			reservation.TenantId(t.tenant.Uuid()),
			reservation.Status(resConfirmed),
			reservation.DateStartLT(t.now.Add(-grace)),
			reservation.DateCheckedInIsNil(),
			reservation.DateErasedIsNil(),
		)
		if after != nil {
			q = q.Where(reservation.IdGT(*after))
		}
		rs, err := q.Order(ent.Asc(reservation.FieldId)).Limit(sweepPage).All(t.ctx)
		if err != nil || len(rs) == 0 {
			return err
		}
		while, err := t.while()
		if err != nil {
			return err
		}
		for _, r := range rs {
			spaces, err := t.spacesOnly(r.Id)
			if err != nil {
				return err
			}
			if !spaces && r.DateEnd.After(t.now) {
				// Equipment is picked up through a custody, any time until it is
				// due back.
				continue
			}
			if while != "" {
				closed, err := t.closeReservation(r, resExpired, "reservation.expire", app.ReservationReleased_builder{
					Reservation: pdid.Id(r.Id).Bytes(),
					Name:        r.Name,
					From:        resConfirmed,
					Workspace:   while,
				}.Build())
				if err != nil {
					return err
				}
				if !closed {
					continue
				}
				body := "워크스페이스가 읽기 전용이라 수령할 수 없는 동안 기간이 지나 예약이 해제되었습니다"
				if spaces {
					body = fmt.Sprintf("워크스페이스가 읽기 전용이라 체크인할 수 없는 동안 시작 후 %d분이 지나 예약이 해제되었습니다", int(grace.Minutes()))
				}
				if err := t.notifyParty(r.PartyId, "reservation.expired", "예약 해제: "+r.Name, body, pdid.Id(r.Id), "/reservations"); err != nil {
					return err
				}
				continue
			}
			closed, err := t.closeReservation(r, resNoShow, "reservation.no_show", app.ReservationReleased_builder{
				Reservation: pdid.Id(r.Id).Bytes(),
				Name:        r.Name,
			}.Build())
			if err != nil {
				return err
			}
			if !closed {
				continue
			}
			body := fmt.Sprintf("시작 후 %d분 안에 체크인하지 않아 예약이 해제되었습니다", int(grace.Minutes()))
			if !spaces {
				body = "기간 안에 수령하지 않아 예약이 해제되었습니다"
			}
			if err := t.notifyParty(r.PartyId, "reservation.no_show", "예약 해제: "+r.Name, body, pdid.Id(r.Id), "/reservations"); err != nil {
				return err
			}
		}
		if len(rs) < sweepPage {
			return nil
		}
		after = &rs[len(rs)-1].Id
	}
}

// sweepPage is how many rows a sweep that passes some of them over reads at
// a time ([sweepNoShows], [sweepKits], [sweepLoans], [sweepWork]).
var sweepPage = 200

// sweepFinished completes room reservations whose time is over. Equipment is
// completed by its return instead.
//
// Where nobody is held to checking in (`no_show_minutes` below zero, or the
// deployment's zero), what was booked and not taken up is let go of by
// nothing else: a room is completed, used as it was booked, and equipment
// nobody picked up by the end of its time -- it is picked up to be used --
// expired (`reservation.expire`, `from: confirmed`, D70): no no-show, which
// such a workspace counts none of, nor used. It is over, and told to nobody,
// as a room completed is not. While the workspace is read-only, which takes
// no pickup, it says so (`workspace: readonly`).
//
// It reads every one, a page after another in the order of their
// identifiers (loft#279): what it passes over -- equipment still out past its
// end, which its return completes -- would otherwise fill the one page it
// read every pass, and a room that ended behind it would never be completed.
func sweepFinished(t *Tx) error {
	unchecked := t.settings().noShow <= 0
	states := []string{resInUse}
	if unchecked {
		// Nobody is held to checking in, so a confirmed room was used.
		states = append(states, resConfirmed)
	}
	var after *uuid.UUID
	for {
		q := t.db.Reservation.Query().Where(
			reservation.TenantId(t.tenant.Uuid()),
			reservation.StatusIn(states...),
			reservation.DateEndLT(t.now),
			reservation.DateErasedIsNil(),
		)
		if after != nil {
			q = q.Where(reservation.IdGT(*after))
		}
		rs, err := q.Order(ent.Asc(reservation.FieldId)).Limit(finishedPage).All(t.ctx)
		if err != nil {
			return err
		}
		if err := t.finish(rs); err != nil {
			return err
		}
		if len(rs) < finishedPage {
			return nil
		}
		after = &rs[len(rs)-1].Id
	}
}

// finishedPage is how many ended reservations [sweepFinished] reads at a
// time.
var finishedPage = 200

// finish is [sweepFinished]'s work of one page of ended reservations.
func (t *Tx) finish(rs []*ent.Reservation) error {
	rooms, err := t.spacesOnlyOf(rs)
	if err != nil {
		return err
	}
	for _, r := range rs {
		if !rooms[r.Id] {
			if r.Status != resConfirmed {
				// Picked up: completed by its return.
				continue
			}
			while, err := t.while()
			if err != nil {
				return err
			}
			if _, err := t.closeReservation(r, resExpired, "reservation.expire", app.ReservationReleased_builder{
				Reservation: pdid.Id(r.Id).Bytes(),
				Name:        r.Name,
				From:        resConfirmed,
				Workspace:   while,
			}.Build()); err != nil {
				return err
			}
			continue
		}
		if _, err := t.closeReservation(r, resCompleted, "reservation.complete", app.ReservationDecided_builder{
			Reservation: pdid.Id(r.Id).Bytes(),
			Name:        r.Name,
			Ended:       true,
		}.Build()); err != nil {
			return err
		}
	}
	return nil
}

// closedPast is what passed its time while the workspace was closed, from
// `since` until now (D70, design 7.15): what the sweeps would have let go of
// meanwhile as nobody took it up, had they swept it ([Sweeper.Pass]) -- a
// hold past its expiry (sweepHolds), a request past its beginning
// (sweepRequests), a room nobody checked in to past its grace and equipment
// nobody picked up past the end of its time, or its grace when that is later
// (sweepNoShows, sweepFinished). Nobody could take any of it up: a closed
// workspace takes no call at all (D29, D83). Its restore lets go of it
// ([Tx.expireClosed]).
//
// What was due before the workspace closed was due while it was open, and
// is the sweeps' still; what is due from now on is the people's again. A
// room where nobody is held to checking in is due nothing -- its end
// completes it, used (sweepFinished) -- and neither is what was checked in
// to or picked up: its end or its return is what ends it.
//
// Every one, as one transaction: what it left would be let go of by the next
// pass as nobody's coming. Each is held ([Tx.lockReservations]) and read
// again as it is then, in identifier order, before the restore's moment is
// taken.
func (t *Tx) closedPast(since time.Time) ([]*ent.Reservation, error) {
	grace := t.settings().noShow
	ids, err := t.db.Reservation.Query().Where(
		reservation.TenantId(t.tenant.Uuid()),
		reservation.DateErasedIsNil(),
		reservation.Or(
			reservation.And(reservation.Status(resHeld), reservation.DateExpiredGTE(since), reservation.DateExpiredLT(t.now)),
			reservation.And(reservation.Status(resRequested), reservation.DateStartGTE(since), reservation.DateStartLT(t.now)),
			reservation.And(
				reservation.Status(resConfirmed),
				reservation.DateCheckedInIsNil(),
				reservation.DateStartLT(t.now),
				// Due at its grace, or at its end: one of them since.
				reservation.Or(reservation.DateEndGTE(since), reservation.DateStartGTE(since.Add(-grace))),
			),
		),
	).Ids(t.ctx)
	if err != nil || len(ids) == 0 {
		return nil, err
	}
	slices.SortFunc(ids, func(a, b uuid.UUID) int { return a.Compare(b) })
	held := make([]pdid.Id, 0, len(ids))
	for _, v := range ids {
		held = append(held, pdid.Id(v))
	}
	if err := t.lockReservations(held...); err != nil {
		return nil, err
	}
	out := make([]*ent.Reservation, 0, len(ids))
	for page := range slices.Chunk(ids, 500) {
		rs, err := t.db.Reservation.Query().Where(
			reservation.TenantId(t.tenant.Uuid()),
			reservation.IdIn(page...),
		).Order(reservation.ById()).All(t.ctx)
		if err != nil {
			return nil, err
		}
		for _, r := range rs {
			var due time.Time
			switch {
			case r.DateErased != nil:
				continue
			case r.Status == resHeld && r.DateExpired != nil:
				due = *r.DateExpired
			case r.Status == resRequested:
				due = r.DateStart
			case r.Status == resConfirmed && r.DateCheckedIn == nil:
				spaces, err := t.spacesOnly(r.Id)
				if err != nil {
					return nil, err
				}
				switch {
				case spaces && grace <= 0:
					continue
				case spaces:
					due = r.DateStart.Add(grace)
				default:
					due = later(r.DateEnd, r.DateStart.Add(max(grace, 0)))
				}
			default:
				continue
			}
			if due.Before(since) || !due.Before(t.now) {
				continue
			}
			out = append(out, r)
		}
	}
	return out, nil
}

// expireClosed lets go of what passed its time while the workspace was
// closed ([Tx.closedPast]), as part of the restore that opens it (D70): each
// an expiry of the reservation's own, from what it was -- a hold, a request,
// or a confirmed one, which is no no-show -- saying it was while the
// workspace was closed (`workspace: closed`), and a child of the restore's
// event, whose cause it is (design D34). Whoever restored it did what it
// did. It is told to nobody: every one of them is over, and nothing about it
// is to be done; a booking that waited for what one of them held, and has it
// now, is told it has, as it would be by the next pass ([Tx.heal]).
//
// How many it let go of is the restore's to say (`WorkspaceRestored.expired`,
// design 7.15), and the restore's children are each one of them.
func (t *Tx) expireClosed(rs []*ent.Reservation) error {
	for _, r := range rs {
		id := pdid.Id(r.Id)
		said := app.ReservationReleased_builder{
			Reservation: id.Bytes(),
			Name:        r.Name,
			From:        r.Status,
			Workspace:   whileClosed,
		}.Build()
		if err := t.child("reservation.expire", id, t.now, "", said, func() error { return t.release(id, resExpired) }); err != nil {
			return err
		}
	}
	if len(rs) > 0 {
		log.From(t.ctx).InfoContext(t.ctx, "domain: what passed its time while the workspace was closed expired as it was restored",
			"workspace", t.tenant.String(), "expired", len(rs))
	}
	return nil
}

// ahead is how long before a loan is due, or work is to start, it is told.
const ahead = 24 * time.Hour

// noticedOf says whether a notice of `kind` was written about `subject` for
// `due`: since that came within [ahead], which is when a sweep tells it. One
// written before was of a due it had then (D99): a loan extended and work
// moved are told again, of the one they have now. A due moved by less than
// what was left of the day it was told in is told once, for both.
func (t *Tx) noticedOf(kind string, subject uuid.UUID, due time.Time) (bool, error) {
	return t.db.Notification.Query().Where(
		notification.TenantId(t.tenant.Uuid()),
		notification.Kind(kind),
		notification.SubjectId(subject),
		notification.DateCreatedGTE(due.Add(-ahead)),
	).Exist(t.ctx)
}

// sweepLoans reminds whoever holds a loan the day before it is due, and tells
// them and the managers once it is late. And a loan late holds what it lent
// until it is back (D53): what was booked of it after its due says so, and is
// told ([Tx.rehold]). Found late is an operation of its own, each loan's
// ([Tx.overdue], D55), which what holding it so does is part of.
//
// A read-only workspace is told none of it (D67, [ReadOnlyTells]): each asks
// for a return it does not take. Its loans are found late all the same, once
// of each due -- `overdue_noticed` is that one was -- and once it writes
// again, what nobody was told is told, of what is so then ([Tx.lateUntold]);
// a reminder of a due is asked again every pass, and is told while it is so.
func sweepLoans(t *Tx) error {
	late, err := t.db.Custody.Query().Where(
		custody.TenantId(t.tenant.Uuid()),
		custody.Status("open"),
		custody.DateDueLT(t.now),
		custody.OverdueNoticed(false),
		custody.DateErasedIsNil(),
	).Limit(200).All(t.ctx)
	if err != nil {
		return err
	}
	if len(late) > 0 {
		// The tree's lock, which a return takes too, and then what a
		// booking of anything they lent holds, all at once (hold.go).
		if err := t.lockTree(); err != nil {
			return err
		}
		things := []uuid.UUID{}
		for _, c := range late {
			hs, err := t.holdsOf(c.Id)
			if err != nil {
				return err
			}
			for _, h := range hs {
				things = append(things, h.ResourceId)
			}
		}
		if err := t.holdThings(things, nil); err != nil {
			return err
		}
	}
	for _, c := range late {
		// As it is now that nothing changes it: returned, or given a later
		// due, meanwhile, it is not late.
		if c, err = t.custodyOf(c.Id); err != nil {
			return err
		}
		if c.Status != "open" || c.OverdueNoticed || c.DateDue == nil || !c.DateDue.Before(t.now) {
			continue
		}
		if err := t.overdue(c); err != nil {
			return err
		}
		if err := t.rehold(c); err != nil {
			return err
		}
		if err := t.tellLate(c); err != nil {
			return err
		}
		if _, err := t.next.Custody().Patch(t.ctx, app.CustodyPatchRequest_builder{
			Ref:              app.CustodyRef_builder{Id: pdid.Id(c.Id).Bytes()}.Build(),
			OverdueNoticed:   z.Ptr(true),
			DateUpdatedForce: z.Ptr(true),
		}.Build()); err != nil {
			return err
		}
	}
	// And what is late that nobody was told is: found so while the workspace
	// was read-only (D67).
	if err := t.lateUntold(len(late) > 0); err != nil {
		return err
	}

	// Every loan due within the day, a page after another in the order of
	// their identifiers (loft#398): the ones reminded already are passed
	// over, and would otherwise fill the one page read every pass.
	var after *uuid.UUID
	for {
		q := t.db.Custody.Query().Where(
			custody.TenantId(t.tenant.Uuid()),
			custody.Status("open"),
			custody.DateDueGTE(t.now),
			custody.DateDueLT(t.now.Add(ahead)),
			custody.DateErasedIsNil(),
		)
		if after != nil {
			q = q.Where(custody.IdGT(*after))
		}
		soon, err := q.Order(ent.Asc(custody.FieldId)).Limit(sweepPage).All(t.ctx)
		if err != nil {
			return err
		}
		for _, c := range soon {
			ok, err := t.noticedOf("custody.due", c.Id, *c.DateDue)
			if err != nil || ok {
				if err != nil {
					return err
				}
				continue
			}
			if err := t.notifyParty(c.PartyId, "custody.due", "반납 예정 알림",
				fmt.Sprintf("%s까지 반납해 주세요", t.when(*c.DateDue)), pdid.Id(c.Id), "/custody"); err != nil {
				return err
			}
		}
		if len(soon) < sweepPage {
			return nil
		}
		after = &soon[len(soon)-1].Id
	}
}

// overdue records that `c` was found past its due with some of what it lent
// not back (D55): the loan's event, at the moment it was found so -- what it
// holds says the due it missed -- and one of each asset of it still out,
// whose cause it is, so that the loan's history and each thing's say when it
// was late. Nobody is in either: whose loan it is is the loan's to say. What
// finding it late does after this is part of it: a reservation that waits
// for what it holds waits under it ([Tx.changed]).
func (t *Tx) overdue(c *ent.Custody) error {
	said := func(asset []byte) *app.CustodyOverdue {
		return app.CustodyOverdue_builder{Custody: pdid.Id(c.Id).Bytes(), DateDue: ts(*c.DateDue), Asset: asset}.Build()
	}
	if err := t.begin(nil, "custody.overdue", pdid.Id(c.Id), t.now, "", said(nil)); err != nil {
		return err
	}
	ls, err := t.db.CustodyLine.Query().Where(
		custodyline.TenantId(t.tenant.Uuid()),
		custodyline.CustodyId(c.Id),
	).Order(custodyline.ById()).All(t.ctx)
	if err != nil {
		return err
	}
	kids := []past.Child{}
	for _, l := range ls {
		if l.AssetId == (uuid.UUID{}) || l.Quantity-l.ReturnedQuantity <= 0 {
			continue
		}
		a := pdid.Id(l.AssetId)
		kids = append(kids, past.Child{Event: past.Event{Kind: "custody.overdue", Subject: a, DateOccurred: t.now, Value: said(a.Bytes())}})
	}
	_, err = t.op.Batch(t.ctx, kids)
	return err
}

// tellLate tells whoever has loan `c` that it is late, and whoever manages
// it -- and whoever has it that a booking waits for what it lent, when one
// does.
func (t *Tx) tellLate(c *ent.Custody) error {
	body := fmt.Sprintf("%s에 반납하기로 한 물품이 아직 반납되지 않았습니다", t.when(*c.DateDue))
	waited, err := t.waitedFor(c)
	if err != nil {
		return err
	}
	if waited {
		body += ". 이 물품을 잡은 예약이 기다리고 있습니다"
	}
	name := t.partyName(c.PartyId)
	if err := t.notifyParty(c.PartyId, "custody.overdue", "반납 기한이 지났습니다", body, pdid.Id(c.Id), "/custody"); err != nil {
		return err
	}
	return t.notifyWhoMay(app.CustodyService_Return_FullMethodName, "custody.overdue", "연체: "+name,
		fmt.Sprintf("%s 반납 예정이던 대여가 연체되었습니다", t.when(*c.DateDue)), pdid.Id(c.Id), "/custody")
}

// lateUntold tells of the loans found late that nobody was told are: found
// so while the workspace was read-only, which is told of none (D67), and
// told once it writes again -- the first pass it does, of what is so then,
// so that a loan given back meanwhile, or given a later due, is told of
// nothing. Whether a loan was told is whether a notice of its being late was
// written after its due: one told of a due before, and given a later one
// since, was told nothing of this one. Each is told as it would have been as
// it was found late ([Tx.tellLate]), and with what its being late did to the
// bookings of what it lent that is so still, which finding it so told then
// ([Tx.retellLate]). `locked` is that this transaction holds the tree's lock
// already.
//
// A workspace with nobody to manage it -- nobody roster says may take a loan
// back (D89) -- is told nothing, and asked nothing again each pass: a loan is
// told by a notice to whoever may, which is not written while there is
// nobody.
func (t *Tx) lateUntold(locked bool) error {
	quiet, err := t.readonly()
	if err != nil || quiet {
		return err
	}
	untold := func() ([]*ent.Custody, error) {
		return t.db.Custody.Query().Where(
			custody.TenantId(t.tenant.Uuid()),
			custody.Status("open"),
			custody.DateDueLT(t.now),
			custody.OverdueNoticed(true),
			custody.DateErasedIsNil(),
			untoldOf("custody.overdue"),
		).Order(custody.ByDateDue(), custody.ById()).Limit(200).All(t.ctx)
	}
	cs, err := untold()
	if err != nil || len(cs) == 0 {
		return err
	}
	managers, err := t.whoMay(app.CustodyService_Return_FullMethodName)
	if err != nil || len(managers) == 0 {
		return err
	}
	if !locked {
		// The tree's lock, which a return takes too, and then the loans as
		// they are now that nothing changes them: given back meanwhile, or
		// told by another pass that went first.
		if err := t.lockTree(); err != nil {
			return err
		}
		if cs, err = untold(); err != nil {
			return err
		}
	}
	for _, c := range cs {
		if err := t.retellLate(c); err != nil {
			return err
		}
		if err := t.tellLate(c); err != nil {
			return err
		}
	}
	return nil
}

// untoldOf is a loan of which no notice of `kind` was written after its due:
// nobody was told of the due it missed.
func untoldOf(kind string) predicate.Custody {
	return func(s *sql.Selector) {
		b := sql.Dialect(s.Dialect())
		told := b.Table(notification.Table).As("told")
		s.Where(sql.NotExists(
			b.Select(told.C(notification.FieldId)).From(told).Where(sql.And(
				sql.ColumnsEQ(told.C(notification.FieldTenantId), s.C(custody.FieldTenantId)),
				sql.EQ(told.C(notification.FieldKind), kind),
				sql.ColumnsEQ(told.C(notification.FieldSubjectId), s.C(custody.FieldId)),
				sql.ColumnsGT(told.C(notification.FieldDateCreated), s.C(custody.FieldDateDue)),
			)),
		))
	}
}

// retellLate tells, of a loan found late while its workspace was read-only
// and told only now (D67), what its being late did to the bookings of what
// it lent that is so still -- as finding it so told it then ([Tx.taken]):
// whoever runs the reservations, and whoever each is for, that what it holds
// is out over the time of the bookings that take it from now on
// ([Tx.tellOut]); and, of the pools around what it lent, the bookings that
// wait for some of one and that nobody was told wait ([Tx.tellShort]).
func (t *Tx) retellLate(c *ent.Custody) error {
	hs, err := t.holdsOf(c.Id)
	if err != nil || len(hs) == 0 {
		return err
	}
	ss := make([]outSpan, 0, len(hs))
	things := make([]uuid.UUID, 0, len(hs))
	for _, h := range hs {
		things = append(things, h.ResourceId)
		if h.DateEnd.After(t.now) {
			ss = append(ss, outSpan{thing: h.ResourceId, from: t.now, to: h.DateEnd})
		}
	}
	if len(ss) > 0 {
		by, err := t.takers(ss)
		if err != nil {
			return err
		}
		if err := t.tellOut(c, by); err != nil {
			return err
		}
	}
	ws, err := t.waitingUntold(things)
	if err != nil {
		return err
	}
	return t.tellShort(ws)
}

// waitingUntold answers the bookings that wait for some of a pool around
// these things ([Tx.circle]) and that nobody was told wait: no notice of a
// pool's being short was written about the booking since it began to (D67)
// -- of the pool, one told since may have been of another booking of it. The
// one that has waited longest first.
func (t *Tx) waitingUntold(things []uuid.UUID) ([]poolWait, error) {
	around, err := t.circle(things)
	if err != nil || len(around) == 0 {
		return nil, err
	}
	of := make(map[uuid.UUID]*resource, len(around))
	ids := make([]uuid.UUID, 0, len(around))
	for _, p := range around {
		of[p.asset.Id] = p
		ids = append(ids, p.asset.Id)
	}
	as, err := t.db.Allocation.Query().Where(
		allocation.TenantId(t.tenant.Uuid()),
		allocation.ResourceIdIn(ids...),
		allocation.Kind(allocWaiting),
		allocation.DateEndGT(t.now),
		allocation.RefIdNotNil(),
	).Order(allocation.ByDateCreated(), allocation.ById()).All(t.ctx)
	if err != nil || len(as) == 0 {
		return nil, err
	}
	out := []poolWait{}
	for _, a := range as {
		r, err := t.db.Reservation.Query().Where(reservation.Id(*a.RefId), reservation.TenantId(t.tenant.Uuid())).Only(t.ctx)
		if ent.IsNotFound(err) {
			continue
		}
		if err != nil {
			return nil, err
		}
		if !waits(r.Status) || !r.DateEnd.After(t.now) || r.DateErased != nil {
			continue
		}
		told, err := t.db.Notification.Query().Where(
			notification.TenantId(t.tenant.Uuid()),
			notification.Kind("reservation.conflict"),
			notification.SubjectId(r.Id),
			notification.DateCreatedGTE(a.DateUpdated),
		).Exist(t.ctx)
		if err != nil {
			return nil, err
		}
		if told {
			continue
		}
		out = append(out, poolWait{r: r, pool: of[a.ResourceId], units: a.Units, from: later(a.DateStart, t.now)})
	}
	return out, nil
}

func (t *Tx) partyName(id uuid.UUID) string {
	p, err := t.db.Party.Query().Where(party.Id(id), party.TenantId(t.tenant.Uuid())).Only(t.ctx)
	if err != nil {
		return "-"
	}
	return p.Name
}

// sweepWork tells the managers about scheduled work a day ahead -- and about
// work whose time came while nobody was told, as what it is then: scheduled
// still, its time past (D68). A read-only workspace is told it once it
// writes again, and a closed one once it is restored (D67, D68).
//
// It reads every one, a page after another in the order of their
// identifiers (loft#398): work told of already stays scheduled until somebody
// starts, completes or cancels it, and would otherwise fill the one page read
// every pass.
func sweepWork(t *Tx) error {
	var after *uuid.UUID
	for {
		q := t.db.WorkOrder.Query().Where(
			workorder.TenantId(t.tenant.Uuid()),
			workorder.Status("scheduled"),
			workorder.DateStartLT(t.now.Add(ahead)),
			workorder.DateErasedIsNil(),
		)
		if after != nil {
			q = q.Where(workorder.IdGT(*after))
		}
		ws, err := q.Order(ent.Asc(workorder.FieldId)).Limit(sweepPage).All(t.ctx)
		if err != nil {
			return err
		}
		for _, w := range ws {
			ok, err := t.noticedOf("work.due", w.Id, *w.DateStart)
			if err != nil {
				return err
			}
			if ok {
				continue
			}
			body := "오늘 예정입니다"
			switch {
			case w.DateStart != nil && w.DateStart.Before(t.now):
				body = t.when(*w.DateStart) + " 예정이었고 아직 시작하지 않았습니다"
			case w.DateStart != nil:
				body = t.when(*w.DateStart) + " 예정입니다"
			}
			if err := t.notifyWhoMay(app.WorkOrderService_Update_FullMethodName, "work.due", "예정된 작업: "+w.Name, body, pdid.Id(w.Id), "/work"); err != nil {
				return err
			}
		}
		if len(ws) < sweepPage {
			return nil
		}
		after = &ws[len(ws)-1].Id
	}
}
