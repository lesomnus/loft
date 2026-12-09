package domain

import (
	"context"
	"log/slog"
	"slices"
	"strings"
	"uuid"

	"github.com/lesomnus/otx/log"
	"github.com/lesomnus/payday/pdid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/internal/ent/itemmodel"
	"github.com/lesomnus/loft/internal/ent/party"
	"github.com/lesomnus/loft/internal/ent/predicate"
)

// The searches of what an asset takes a name from -- people, teams and the
// rest, and models -- as `AssetService.Search` is of assets (loft#91): a
// deployment that names a search engine asks it (D31), and what it finds is
// read through the wall, best first; one that names none asks the database,
// which reads every row of the tenant. With nothing typed it is the filters
// alone, and the database answers it either way.

// page is what a search asked for, within what it may: fifty if it said
// nothing, five hundred at most. The database pages what the engine found
// too, so there is no window past which it cannot.
func page(size, offset uint32) (int, int) {
	n := int(size)
	if n <= 0 || n > 500 {
		n = 50
	}
	return n, int(offset)
}

// unanswered is what a search the engine did not answer says: the engine's
// error is the log's, and the caller is asked to try again rather than
// answered from the database behind its back.
func (t *Tx) unanswered(err error) error {
	log.From(t.ctx).WarnContext(t.ctx, "search: the engine did not answer", slog.Any("err", err))
	return status.Error(codes.Unavailable, "지금은 검색할 수 없습니다. 잠시 뒤에 다시 해 보세요")
}

// Search finds people, teams, organizations and vendors by a name or part of
// it, a code, or the team one is in.
// A text too short is refused, as [domainAsset.Search] refuses it.
func (s domainParty) Search(ctx context.Context, req *app.PartySearchRequest) (*app.PartySearchResponse, error) {
	t, err := s.read(ctx)
	if err != nil {
		return nil, err
	}
	kind := req.GetKind()
	if kind != "" && !slices.Contains(PartyKinds, kind) {
		return nil, invalid("kind", "구분이 올바르지 않습니다 (%s)", strings.Join(PartyKinds, ", "))
	}
	q, err := query(req.GetQ())
	if err != nil {
		return nil, err
	}
	engine := q != "" && t.deps.Finder != nil
	size, offset := page(req.GetSize(), req.GetOffset())

	var keys []uuid.UUID
	var total int
	if engine {
		ks, n, err := t.searchPartiesEngine(q, kind, offset, size)
		if err != nil {
			return nil, err
		}
		keys, total = ks, n
	} else {
		ps := []predicate.Party{party.TenantId(t.tenant.Uuid()), party.DateErasedIsNil()}
		if kind != "" {
			ps = append(ps, party.Kind(kind))
		}
		if q != "" {
			ps = append(ps, predicate.Party(like(t.postgres(), []string{party.FieldName, party.FieldCode}, q)))
		}
		rows := t.db.Party.Query().Where(ps...)
		if total, err = rows.Clone().Count(ctx); err != nil {
			return nil, err
		}
		if keys, err = rows.Order(party.ByName(), party.ById()).Offset(offset).Limit(size).Ids(ctx); err != nil {
			return nil, err
		}
	}

	items := make([]*app.Party, 0, len(keys))
	for _, k := range keys {
		// One the caller may not see, or that went since it was found, is
		// left out.
		v, err := t.next.Party().Get(t.ctx, app.PartyGetRequest_builder{Ref: app.PartyById(pdid.Id(k).Bytes())}.Build())
		if err != nil {
			continue
		}
		items = append(items, v)
	}
	return app.PartySearchResponse_builder{Items: items, Total: uint32(total)}.Build(), nil
}

// Search finds models by a name, who makes it, a code, or what it is a model
// of. A text too short is refused, as [domainAsset.Search] refuses it.
func (s domainItemModel) Search(ctx context.Context, req *app.ItemModelSearchRequest) (*app.ItemModelSearchResponse, error) {
	t, err := s.read(ctx)
	if err != nil {
		return nil, err
	}
	q, err := query(req.GetQ())
	if err != nil {
		return nil, err
	}
	engine := q != "" && t.deps.Finder != nil
	size, offset := page(req.GetSize(), req.GetOffset())
	var kind uuid.UUID
	if req.HasType() {
		kind = uuidOf(req.GetType().GetId())
	}

	var keys []uuid.UUID
	var total int
	if engine {
		ks, n, err := t.searchModelsEngine(q, kind, offset, size)
		if err != nil {
			return nil, err
		}
		keys, total = ks, n
	} else {
		ps := []predicate.ItemModel{itemmodel.TenantId(t.tenant.Uuid()), itemmodel.DateErasedIsNil()}
		if kind != uuid.Nil() {
			ps = append(ps, itemmodel.TypeId(kind))
		}
		if q != "" {
			ps = append(ps, predicate.ItemModel(like(t.postgres(), []string{itemmodel.FieldName, itemmodel.FieldMaker, itemmodel.FieldCode}, q)))
		}
		rows := t.db.ItemModel.Query().Where(ps...)
		if total, err = rows.Clone().Count(ctx); err != nil {
			return nil, err
		}
		if keys, err = rows.Order(itemmodel.ByName(), itemmodel.ById()).Offset(offset).Limit(size).Ids(ctx); err != nil {
			return nil, err
		}
	}

	items := make([]*app.ItemModel, 0, len(keys))
	for _, k := range keys {
		v, err := t.next.ItemModel().Get(t.ctx, app.ItemModelGetRequest_builder{Ref: app.ItemModelById(pdid.Id(k).Bytes())}.Build())
		if err != nil {
			continue
		}
		items = append(items, v)
	}
	return app.ItemModelSearchResponse_builder{Items: items, Total: uint32(total)}.Build(), nil
}
