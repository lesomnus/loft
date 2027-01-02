package domain_test

import (
	"fmt"
	"testing"
	"time"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/server/domain"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// What a sweep passes over fills no page it stops at (loft#398), as the
// finished sweep's does not (loft#279): each test fills a page of two with
// what its sweep passes over, and the one behind them is reached in the same
// pass.

// TestALoanDueIsRemindedHoweverManyWereRemindedAlready: loans reminded
// already are due still, and the one lent after them is reminded too.
func TestALoanDueIsRemindedHoweverManyWereRemindedAlready(t *testing.T) {
	e := newEnv(t)
	x := e.x
	domain.SetSweepPage(t, 2)
	kimCtx, kim := e.person("member")

	due := e.now.Add(12 * time.Hour)
	for i := range 2 {
		e.lend(kim, due, e.item(fmt.Sprintf("업무폰 %d", i+1), fmt.Sprintf("PH-%d", i+1), nil, day))
	}
	e.sweep()
	x.Len(e.notices(kimCtx, "custody.due"), 2)

	// Lent after them: identifiers grow, so it is past the first page.
	e.lend(kim, due, e.item("업무폰 3", "PH-3", nil, day))
	e.sweep()
	x.Len(e.notices(kimCtx, "custody.due"), 3, "behind a page of loans reminded already")
	e.sweep()
	x.Len(e.notices(kimCtx, "custody.due"), 3, "and each once")
}

// TestWorkComingDueIsToldHoweverMuchWasToldAlready: work told of already is
// scheduled still, and the work scheduled after it is told too.
func TestWorkComingDueIsToldHoweverMuchWasToldAlready(t *testing.T) {
	e := newEnv(t)
	x := e.x
	domain.SetSweepPage(t, 2)
	drill := e.item("드릴", "DR-1", nil, day)

	schedule := func(name string) {
		t.Helper()
		_, err := e.app().WorkOrder().Add(e.owner, app.WorkOrderAddRequest_builder{
			Asset: assetRef(drill), Kind: "inspection", Name: name,
			DateStart: e.in(5 * time.Hour), DateEnd: e.in(6 * time.Hour),
		}.Build())
		x.NoError(err)
	}
	schedule("드릴 점검 1")
	schedule("드릴 점검 2")
	e.sweep()
	x.Len(e.notices(e.owner, "work.due"), 2)

	// Scheduled after them: past the first page.
	schedule("드릴 점검 3")
	e.sweep()
	x.Len(e.notices(e.owner, "work.due"), 3, "behind a page of work told of already")
	e.sweep()
	x.Len(e.notices(e.owner, "work.due"), 3, "and each once")
}

// TestARoomNobodyCameToIsReleasedHoweverMuchEquipmentIsNotPickedUpYet:
// equipment is picked up any time until it is due back, and a room nobody
// checked in to behind more of it than a page holds is released.
func TestARoomNobodyCameToIsReleasedHoweverMuchEquipmentIsNotPickedUpYet(t *testing.T) {
	e := newEnv(t)
	x := e.x
	domain.SetSweepPage(t, 2)
	kimCtx, _ := e.person("member")
	start := e.now.Add(time.Hour).Truncate(time.Minute)

	// Booked before the room: identifiers grow, so the room's comes after
	// both, past the first page.
	loans := []*app.Reservation{}
	for i, name := range []string{"카메라", "렌즈"} {
		a := e.item(name, fmt.Sprintf("NS-%d", i+1), nil, day)
		e.bookable(a, nil)
		r, err := e.reserve(kimCtx, a, start, start.Add(3*time.Hour), named(name+" 대여", false))
		x.NoError(err)
		x.Equal("confirmed", r.GetStatus())
		loans = append(loans, r)
	}
	room := e.space("회의실", nil)
	e.bookable(room, nil)
	met, err := e.reserve(kimCtx, room, start, start.Add(time.Hour), named("주간 회의", false))
	x.NoError(err)
	x.Equal("confirmed", met.GetStatus())

	e.now = start.Add(20 * time.Minute)
	e.sweep()
	x.Equal("no_show", e.reservation(met).GetStatus(), "behind a page of equipment not picked up yet")
	for _, r := range loans {
		x.Equal("confirmed", e.reservation(r).GetStatus(), "picked up any time until it is due back")
	}
}

// TestAMemberFreedIsTakenHoweverManyStillWait: a reservation waits for its
// kit's members for as long as they are taken, and the one that waits behind
// more of them than a page holds takes what is free.
func TestAMemberFreedIsTakenHoweverManyStillWait(t *testing.T) {
	e := newEnv(t)
	x := e.x
	domain.SetSweepPage(t, 2)
	kit := e.kit("촬영 키트")
	kim, _ := e.person("member")
	r, err := e.reserve(kim, kit, e.tomorrow(9, 0), e.tomorrow(12, 0), nil)
	x.NoError(err)

	// Two lights under repair over the booking, given to the kit first:
	// identifiers grow, so what waits for the battery comes after both.
	lights := []*app.Asset{}
	for i := range 2 {
		light := e.item(fmt.Sprintf("조명 %d", i+1), fmt.Sprintf("LT-%d", i+1), nil, day)
		e.bookable(light, nil)
		_, err := e.app().WorkOrder().Add(e.owner, app.WorkOrderAddRequest_builder{
			Asset:     assetRef(light),
			Kind:      "repair",
			Name:      "전원 불량",
			DateStart: timestamppb.New(e.tomorrow(7, 0)),
			DateEnd:   timestamppb.New(e.tomorrow(11, 0)),
			Blocking:  true,
		}.Build())
		x.NoError(err)
		e.relate(light, kit, true)
		x.Equal("waiting", e.allocation(r, light).Kind)
		lights = append(lights, light)
	}

	// And a battery another kit's booking has, which nobody may reserve on
	// its own: letting it go holds no schedule of it, and the sweep takes it.
	battery := e.item("배터리", "BT-1", nil, day)
	spare := e.kit("예비 키트", battery)
	other, err := e.reserve(e.owner, spare, e.tomorrow(8, 0), e.tomorrow(10, 0), nil)
	x.NoError(err)
	e.relate(battery, kit, true)
	x.Equal("waiting", e.allocation(r, battery).Kind)
	e.cancel(e.owner, other)
	x.Equal("waiting", e.allocation(r, battery).Kind, "nobody held its schedule")

	e.sweep()
	x.Equal("reservation", e.allocation(r, battery).Kind, "behind a page of members still taken")
	for _, light := range lights {
		x.Equal("waiting", e.allocation(r, light).Kind, "under repair still")
	}
}

// TestWhatCameFreeAtOnceIsTakenAPageAPass: more came free than a page holds,
// and a pass takes a page of it, the longest waited for first, so that it
// holds no more than that. The rest is the next pass's.
func TestWhatCameFreeAtOnceIsTakenAPageAPass(t *testing.T) {
	e := newEnv(t)
	x := e.x
	domain.SetSweepPage(t, 2)
	kit := e.kit("촬영 키트")
	kim, _ := e.person("member")
	r, err := e.reserve(kim, kit, e.tomorrow(9, 0), e.tomorrow(12, 0), nil)
	x.NoError(err)

	batteries := []*app.Asset{}
	for i := range 3 {
		batteries = append(batteries, e.item(fmt.Sprintf("배터리 %d", i+1), fmt.Sprintf("BT-%d", i+1), nil, day))
	}
	other, err := e.reserve(e.owner, e.kit("예비 키트", batteries...), e.tomorrow(8, 0), e.tomorrow(10, 0), nil)
	x.NoError(err)
	for _, b := range batteries {
		e.now = e.now.Add(time.Minute)
		e.relate(b, kit, true)
		x.Equal("waiting", e.allocation(r, b).Kind)
	}
	e.cancel(e.owner, other)

	kinds := func() []string {
		vs := []string{}
		for _, b := range batteries {
			vs = append(vs, e.allocation(r, b).Kind)
		}
		return vs
	}
	e.sweep()
	x.Equal([]string{"reservation", "reservation", "waiting"}, kinds())
	e.sweep()
	x.Equal([]string{"reservation", "reservation", "reservation"}, kinds())
}
