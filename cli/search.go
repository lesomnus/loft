package cli

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"
	"time"

	"github.com/lesomnus/xli"
	"github.com/lesomnus/xli/arg"
	"github.com/lesomnus/xli/flg"
	"github.com/lesomnus/z"

	app "github.com/lesomnus/loft"
)

// searchWritten is `loft search`, the index a search is answered from when
// the deployment names a search engine (D31, D93), and `loft retention`,
// what the keep windows take out of the history: the operator's.
func searchWritten() []written {
	return append(group(newCmdSearch(), map[string][]string{
		"status":  {app.OperatorSearchService_Status_FullMethodName},
		"reindex": {app.OperatorSearchService_Reindex_FullMethodName},
		"remove":  {app.OperatorSearchService_Remove_FullMethodName},
		"analyze": {app.OperatorSearchService_Analyze_FullMethodName},
	}), group(newCmdRetention(), map[string][]string{
		"plan": {app.OperatorRetentionService_Plan_FullMethodName},
		"run":  {app.OperatorRetentionService_Run_FullMethodName},
	})...)
}

func newCmdSearch() *xli.Command {
	return &xli.Command{
		Name:  "search",
		Brief: "the search index: how it stands, making it again or taking it out, and how the engine splits a text",
		Commands: xli.Commands{
			{
				Name:  "status",
				Brief: "whether the index is whole and current: each type's documents against its rows, its shape, and the queue",
				Handler: xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
					conn, err := operatorFor(ctx, self)
					if err != nil {
						return err
					}
					v, err := app.NewOperatorSearchServiceClient(conn).Status(ctx, &app.OperatorSearchStatusRequest{})
					if err != nil {
						return err
					}
					printStatus(self, v)
					return next(ctx)
				}),
			},
			{
				Name:  "reindex",
				Brief: "make the index again from the database, beside the one that answers, and swap it in once it is whole",
				Handler: xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
					conn, err := operatorFor(ctx, self)
					if err != nil {
						return err
					}
					stream, err := app.NewOperatorSearchServiceClient(conn).Reindex(ctx, &app.OperatorSearchReindexRequest{})
					if err != nil {
						return err
					}
					if err := each(stream, self, func(m *app.OperatorSearchReindexResponse) string {
						if r := m.GetMade(); m.HasMade() {
							self.Printf("made the index again, of shape %s, and it answers now\n", r.GetShape())
							for _, t := range r.GetTypes() {
								self.Printf("  %-10s %d documents\n", t.GetType(), t.GetDocs())
							}
						}
						return m.GetProgress()
					}); err != nil {
						return err
					}
					return next(ctx)
				}),
			},
			{
				Name:  "remove",
				Brief: "delete every index this deployment made in its engine",
				Flags: flg.Flags{&flg.Switch{Name: "yes", Brief: "do it; without this it only says what it would do"}},
				Handler: xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
					conn, err := operatorFor(ctx, self)
					if err != nil {
						return err
					}
					v, err := app.NewOperatorSearchServiceClient(conn).Remove(ctx, app.OperatorSearchRemoveRequest_builder{DryRun: !yes(self)}.Build())
					if err != nil {
						return err
					}
					held := []string{}
					for _, t := range v.GetTypes() {
						if t.GetCounted() {
							held = append(held, fmt.Sprintf("%d %s", t.GetDocs(), t.GetType()))
						}
					}
					what := "every index this deployment made"
					if len(held) > 0 {
						what += " (documents: " + strings.Join(held, ", ") + ")"
					}
					switch {
					case !v.GetHad():
						self.Printf("this deployment has no index to delete\n")
					case !yes(self):
						self.Printf("would delete %s (--yes deletes)\n", what)
					default:
						self.Printf("deleted %s\n", what)
					}
					return next(ctx)
				}),
			},
			{
				Name:  "analyze",
				Brief: "the words the engine makes of a text: as a name is kept, and as a search asks",
				Args:  arg.Args{&arg.String{Name: "TEXT", Brief: "such as 웹서버"}},
				Handler: xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
					text, _ := arg.Get[string](self, "TEXT")
					conn, err := operatorFor(ctx, self)
					if err != nil {
						return err
					}
					v, err := app.NewOperatorSearchServiceClient(conn).Analyze(ctx, app.OperatorSearchAnalyzeRequest_builder{Text: text}.Build())
					if err != nil {
						return err
					}
					self.Printf("%-8s %s\n", "kept as", strings.Join(v.GetKept(), " · "))
					self.Printf("%-8s %s\n", "asked as", strings.Join(v.GetAsked(), " · "))
					return next(ctx)
				}),
			},
		},
		Handler: xli.RequireSubcommand(),
	}
}

// printStatus says how the index stands as an operator reads it to know
// whether search is healthy: first a line that says whether it is, then
// what says why -- each type, the shape, what is beside it, the queue.
func printStatus(self *xli.Command, v *app.OperatorSearchStatusResponse) {
	q := v.GetQueue()
	now := q.GetDateNow().AsTime()
	ago := func(t interface{ AsTime() time.Time }) string {
		return now.Sub(t.AsTime()).Round(time.Second).String()
	}

	wrong := []string{}
	switch {
	case v.GetKnown() && !v.GetAnswering():
		wrong = append(wrong, "no index answers: a search that asks the engine is refused until one does; `loft search reindex` makes one")
	case v.GetKnown() && v.GetShapeAnswering() != v.GetShape():
		wrong = append(wrong, fmt.Sprintf("the index that answers was made for shape %s, and this build makes %s: a server makes it again as it starts, or `loft search reindex`", v.GetShapeAnswering(), v.GetShape()))
	}
	for _, t := range v.GetTypes() {
		switch {
		case !t.GetCounted():
		case t.GetDocs() > t.GetRows():
			wrong = append(wrong, fmt.Sprintf("%s has %d documents more than rows: documents of something gone, which `loft search reindex` clears", t.GetType(), t.GetDocs()-t.GetRows()))
		case t.GetDocs() < t.GetRows() && q.GetDue() == 0 && v.GetAnswering():
			wrong = append(wrong, fmt.Sprintf("%s has %d rows with no document and nothing in the queue: written past the servers, which `loft search reindex` makes whole", t.GetType(), t.GetRows()-t.GetDocs()))
		}
	}
	if q.GetPutOff() > 0 {
		wrong = append(wrong, fmt.Sprintf("%d lines put off for failing, the oldest written %s ago, one put off %d times: the server's log says why", q.GetPutOff(), ago(q.GetDatePutOffOldest()), q.GetPutOffMost()))
	}
	if q.HasDateUnkept() {
		wrong = append(wrong, fmt.Sprintf("a server with no engine said it runs %s ago: what it writes is not indexed, and the index is made again once none has for some minutes", ago(q.GetDateUnkept())))
	}
	if v.GetBeside() {
		wrong = append(wrong, "another index is beside the one that answers: a reindex running, or one that stopped part way, which the next removes; the second write of each removal waits until it is gone")
	}
	behind := q.GetDue() > 0 && now.Sub(q.GetDateOldest().AsTime()) > time.Minute
	if behind {
		wrong = append(wrong, fmt.Sprintf("behind the database: %d lines due, the oldest written %s ago", q.GetDue(), ago(q.GetDateOldest())))
	}

	switch {
	case len(wrong) == 0 && v.GetKnown():
		self.Printf("healthy: an index of this build's shape answers, and it is current\n")
	case len(wrong) == 0:
		self.Printf("current, as far as the queue says: the engine cannot say what index it has\n")
	default:
		self.Printf("not healthy:\n")
		for _, w := range wrong {
			self.Printf("  - %s\n", w)
		}
	}

	self.Printf("\n%-10s %10s %10s\n", "type", "documents", "rows")
	for _, t := range v.GetTypes() {
		docs := "?"
		if t.GetCounted() {
			docs = fmt.Sprint(t.GetDocs())
		}
		self.Printf("%-10s %10s %10d\n", t.GetType(), docs, t.GetRows())
	}
	self.Printf("\nshape      this build %s", v.GetShape())
	switch {
	case !v.GetKnown():
		self.Printf("; the engine cannot say what its index was made for\n")
	case v.GetAnswering():
		self.Printf(", the index that answers %s\n", v.GetShapeAnswering())
	default:
		self.Printf(", and no index answers\n")
	}
	self.Printf("queue      %d due", q.GetDue())
	if q.GetDue() > 0 {
		self.Printf(" (the oldest written %s ago)", ago(q.GetDateOldest()))
	}
	self.Printf(", %d put off for failing, %d removals waiting their second write, %d second writes waiting on another index\n",
		q.GetPutOff(), q.GetWaiting(), q.GetWaitingOnFill())
}

// newCmdRetention is `loft retention`: what the keep windows take out of the
// history (design 8.2, 8.3). `plan` is the dry run design 8.3 asks for before
// anything; `run` takes it, and only when `app.retention.apply` says the
// deployment may.
func newCmdRetention() *xli.Command {
	pass := func(name, brief string, dry bool) *xli.Command {
		return &xli.Command{
			Name:  name,
			Brief: brief,
			Flags: flg.Flags{&flg.String{Name: "tenant", Brief: "one workspace, by address; every workspace by default"}},
			Handler: xli.OnRun(func(ctx context.Context, self *xli.Command, next xli.Next) error {
				conn, err := operatorFor(ctx, self)
				if err != nil {
					return err
				}
				req := &app.OperatorRetentionRequest{}
				if v := strings.TrimPrefix(str(self, "tenant"), "@"); v != "" {
					req.SetRef(app.OperatorTenantRef_builder{Alias: z.Ptr(v)}.Build())
				}
				c := app.NewOperatorRetentionServiceClient(conn)
				call := c.Run
				if dry {
					call = c.Plan
				}
				stream, err := call(ctx, req)
				if err != nil {
					return err
				}
				apply, last := false, false
				if err := each(stream, self, func(m *app.OperatorRetentionResponse) string {
					if m.HasTaken() {
						printTaken(self, m.GetTaken())
					}
					if m.GetLast() {
						apply, last = m.GetApply(), true
					}
					return m.GetProgress()
				}); err != nil {
					return err
				}
				if !last {
					return errors.New("the entry point ended without saying it was done")
				}
				if dry && !apply {
					self.Printf("(app.retention.apply is off: `loft serve` takes none of this, and `loft retention run` refuses to)\n")
				}
				return next(ctx)
			}),
		}
	}
	return &xli.Command{
		Name:  "retention",
		Brief: "what the keep windows take out of the history",
		Commands: xli.Commands{
			pass("plan", "what a pass would take now, changing nothing", true),
			pass("run", "take it, when app.retention.apply says the deployment may", false),
		},
		Handler: xli.RequireSubcommand(),
	}
}

// printTaken is what a workspace's windows took, or would.
func printTaken(self *xli.Command, x *app.OperatorRetentionTaken) {
	switch {
	case !x.HasDateBefore():
		self.Printf("%s: kept forever\n", x.GetAlias())
		return
	case len(x.GetHeld()) > 0:
		self.Printf("%s: held (%s), nothing goes\n", x.GetAlias(), strings.Join(x.GetHeld(), "; "))
		return
	}
	verb := "took"
	if x.GetDryRun() {
		verb = "would take"
	}
	total := uint32(0)
	for _, n := range x.GetTaken() {
		total += n
	}
	order := []string{"placements", "links", "stewardships", "facts", "events", "reservations", "loans", "counts", "work orders", "stock movements", "attachments"}
	parts := []string{}
	for _, k := range order {
		parts = append(parts, fmt.Sprintf("%d %s", x.GetTaken()[k], k))
	}
	for _, k := range slices.Sorted(maps.Keys(x.GetTaken())) {
		if !slices.Contains(order, k) {
			parts = append(parts, fmt.Sprintf("%d %s", x.GetTaken()[k], k))
		}
	}
	self.Printf("%s: what was over before %s\n", x.GetAlias(), x.GetDateBefore().AsTime().UTC().Format(time.DateOnly))
	self.Printf("  history %s %d: %s\n", verb, total, strings.Join(parts, ", "))
	if len(x.GetLost()) > 0 {
		self.Printf("  files that could not be removed: %s\n", strings.Join(x.GetLost(), ", "))
	}
	if !x.GetDryRun() {
		return
	}
	trail := []string{}
	for _, r := range x.GetTrail() {
		trail = append(trail, fmt.Sprintf("%s %d archived, %d discarded, %d destroyed", r.GetKind(), r.GetArchived(), r.GetDiscarded(), r.GetDestroyed()))
	}
	if len(trail) == 0 {
		trail = append(trail, "nothing")
	}
	self.Printf("  trail would take: %s\n", strings.Join(trail, "; "))
}
