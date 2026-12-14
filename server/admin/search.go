package admin

import (
	"context"
	"errors"
	"time"

	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"

	"github.com/lesomnus/payday/search"

	app "github.com/lesomnus/loft"
)

// operatorSearch is `OperatorSearchService`: the index a search is answered
// from, when the deployment names a search engine (D31, D93). The index is
// payday's, and each of these is its indexer's -- `Indexer.Status`,
// `Reindex`, `RemoveIndexes` -- or the engine's own `Analyze`, built from the
// deployment's configuration as the serving processes are, so the engine,
// the lease and the shape are theirs.
type operatorSearch struct {
	app.UnimplementedOperatorSearchServiceServer
	a Routes
}

// noEngine is what each says in a deployment that names no search engine.
var noEngine = status.Error(codes.FailedPrecondition,
	"search.engine names no engine: this deployment searches its database, and has no index (LOFT_SEARCH_ENGINE)")

// indexer is the indexer the deployment keeps, or the refusal of one that
// names no engine.
func (s operatorSearch) indexer() (*search.Indexer, error) {
	if s.a.S.Index == nil {
		return nil, noEngine
	}
	return s.a.S.Index, nil
}

// types is each type's line of a status, as the message says it.
func types(vs []search.TypeStatus) []*app.OperatorSearchType {
	out := make([]*app.OperatorSearchType, 0, len(vs))
	for _, v := range vs {
		out = append(out, app.OperatorSearchType_builder{
			Type:    v.Type,
			Rows:    uint64(v.Rows),
			Docs:    uint64(v.Docs),
			Counted: v.Counted,
		}.Build())
	}
	return out
}

// at is a moment of the queue's, and nil for none.
func at(v time.Time) *timestamppb.Timestamp {
	if v.IsZero() {
		return nil
	}
	return timestamppb.New(v)
}

// Status is how the index stands, as payday's indexer says it.
func (s operatorSearch) Status(ctx context.Context, _ *app.OperatorSearchStatusRequest) (*app.OperatorSearchStatusResponse, error) {
	ix, err := s.indexer()
	if err != nil {
		return nil, err
	}
	st, err := ix.Status(ctx)
	if err != nil {
		return nil, err
	}
	now, err := ix.Queue.Now(ctx)
	if err != nil {
		return nil, err
	}
	b := st.Behind
	return app.OperatorSearchStatusResponse_builder{
		Types:          types(st.Types),
		Shape:          st.Shape,
		Known:          st.Known,
		Answering:      st.Index.Exists,
		ShapeAnswering: st.Index.Shape,
		Beside:         st.Reindexing(),
		Queue: app.OperatorSearchQueue_builder{
			DateNow:          timestamppb.New(now),
			Due:              uint64(b.Due),
			DateOldest:       at(b.Oldest),
			PutOff:           uint64(b.PutOff),
			DatePutOffOldest: at(b.PutOffOldest),
			PutOffMost:       uint32(b.PutOffMost),
			Waiting:          uint64(b.Waiting),
			WaitingOnFill:    uint64(b.WaitingOnFill),
			DateUnkept:       at(b.Unkept),
		}.Build(),
	}.Build(), nil
}

// Reindex makes the index again from the database (`Indexer.Reindex`),
// saying every heartbeat that it is still at it, and last what it made.
func (s operatorSearch) Reindex(_ *app.OperatorSearchReindexRequest, out grpc.ServerStreamingServer[app.OperatorSearchReindexResponse]) error {
	ctx := out.Context()
	ix, err := s.indexer()
	if err != nil {
		return err
	}
	say := func(m string) error { return out.Send(app.OperatorSearchReindexResponse_builder{Progress: m}.Build()) }
	var r search.Reindexed
	if err := working(ctx, "reindexing", say, func(ctx context.Context, _ progress) error {
		var err error
		r, err = ix.Reindex(ctx)
		return err
	}); err != nil {
		return err
	}
	made := []*app.OperatorSearchType{}
	for _, typ := range ix.Rows.Types() {
		made = append(made, app.OperatorSearchType_builder{Type: typ, Docs: uint64(r.Docs[typ]), Counted: true}.Build())
	}
	return out.Send(app.OperatorSearchReindexResponse_builder{Made: app.OperatorSearchReindexed_builder{
		Shape: r.Shape,
		Types: made,
	}.Build()}.Build())
}

// Remove deletes every index this deployment made in its engine
// (`Indexer.RemoveIndexes`), or says what it would.
func (s operatorSearch) Remove(ctx context.Context, req *app.OperatorSearchRemoveRequest) (*app.OperatorSearchRemoveResponse, error) {
	ix, err := s.indexer()
	if err != nil {
		return nil, err
	}
	st, err := ix.Status(ctx)
	if err != nil {
		return nil, err
	}
	// An engine that cannot say what index it has may have one.
	had := !st.Known || st.Index.Exists || st.Index.Filling
	if had && !req.GetDryRun() {
		if err := ix.RemoveIndexes(ctx); err != nil {
			return nil, err
		}
	}
	return app.OperatorSearchRemoveResponse_builder{Had: had, Types: types(st.Types)}.Build(), nil
}

// analyzer is an engine that can say how it splits a text: payday's
// OpenSearch adapter is one.
type analyzer interface {
	Analyze(ctx context.Context, analyzer, text string) ([]string, error)
}

// Analyze is the words the engine makes of a text, as a name is kept (`ko`)
// and as a search asks (`ko_search`).
func (s operatorSearch) Analyze(ctx context.Context, req *app.OperatorSearchAnalyzeRequest) (*app.OperatorSearchAnalyzeResponse, error) {
	if _, err := s.indexer(); err != nil {
		return nil, err
	}
	a, ok := s.a.S.Engine().(analyzer)
	if !ok {
		return nil, status.Errorf(codes.Unimplemented, "%T cannot say how it splits a text", s.a.S.Engine())
	}
	out := &app.OperatorSearchAnalyzeResponse{}
	for _, v := range []struct {
		analyzer string
		set      func([]string)
	}{{"ko", out.SetKept}, {"ko_search", out.SetAsked}} {
		words, err := a.Analyze(ctx, v.analyzer, req.GetText())
		if err != nil {
			if errors.Is(err, search.ErrNoIndex) {
				return nil, status.Error(codes.FailedPrecondition, "no index answers: `loft search reindex` makes one")
			}
			return nil, err
		}
		v.set(words)
	}
	return out, nil
}
