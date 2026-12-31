package domain

import (
	"bytes"
	"context"
	"encoding/csv"
	"errors"
	"slices"
	"strings"
	"time"
	"uuid"

	app "github.com/lesomnus/loft"
	"github.com/lesomnus/loft/internal/ent"
	"github.com/lesomnus/loft/internal/ent/asset"
	"github.com/lesomnus/loft/internal/ent/assettype"
	"github.com/lesomnus/loft/internal/ent/itemmodel"
)

// The Korean words for loft's own values, which export writes and the pages
// and refusals say.
var (
	kindSay        = map[string]string{"item": "물품", "space": "공간", "kit": "키트", "group": "그룹"}
	reservationSay = map[string]string{"held": "임시 홀드", "requested": "승인 대기", "confirmed": "확정", "in_use": "이용 중", "completed": "완료", "cancelled": "취소", "rejected": "거절", "expired": "만료", "no_show": "노쇼"}
	custodySay     = map[string]string{"open": "진행 중", "returned": "반납 완료"}
	purchaseSay    = map[string]string{"ordered": "주문", "received": "입고 완료", "cancelled": "취소"}
	statusSay      = map[string]string{"ordered": "주문", "active": "사용중", "in_repair": "수리중", "lost": "분실", "retired": "불용", "disposed": "폐기"}
	conditionSay   = map[string]string{"good": "양호", "damaged": "손상", "broken": "고장"}

	// And what the history says (`say.go`, the timeline's rows) in the words
	// the page says them in (`ts/src/words.ts`): a stewardship's role, a
	// stock's movement and how a count's finding was settled; and a relation,
	// as the form that makes one names it (`pages/assets/dialogs/relate.view.tsx`).
	stewardSay    = map[string]string{"owner": "소유", "manager": "관리 담당", "custodian": "보유"}
	movementSay   = map[string]string{"receive": "입고", "consume": "사용", "adjust": "조정", "issue": "지급", "return": "반납", "transfer_in": "이동 입고", "transfer_out": "이동 출고", "convert": "자산 전환"}
	resolutionSay = map[string]string{"open": "미처리", "ok": "정상", "moved": "위치 반영", "lost": "분실 처리", "ignored": "무시"}
	relationSay   = map[string]string{"member_of": "구성품 / 소속", "connected_to": "연결됨"}

	// And what the reports write (design 9.14): what a hand-over is, what a
	// count found and where a count is.
	custodyKindSay = map[string]string{"issue": "지급", "loan": "대여"}
	findingSay     = map[string]string{"seen": "확인", "misplaced": "위치 다름", "missing": "미발견", "unknown": "미등록"}
	countSay       = map[string]string{"open": "진행 중", "closed": "종료"}
)

// errDry is how a dry run ends: everything was done, and is rolled back.
var errDry = errors.New("domain: dry run")

// Export writes the register as a CSV to read: a row an asset, in the words a
// person reads, and the place as a path beside the tag a machine can. Who has
// each is said by name, and two of a name by what tells them apart
// ([namer.readApart]), never by how they are reached: the file is a download,
// kept wherever it is taken (loft#136).
//
// Nothing reads one back. A sheet that edited the register by tag made a
// value people change into what an asset is, so that another workspace's
// sheet edited whatever shared a tag; a workspace is restored from its own
// export instead (design D34).
func (s domainAsset) Export(ctx context.Context, req *app.AssetExportRequest) (*app.AssetExportResponse, error) {
	t, err := s.read(ctx)
	if err != nil {
		return nil, err
	}

	as, err := t.db.Asset.Query().Where(asset.TenantId(t.tenant.Uuid()), asset.DateErasedIsNil()).All(ctx)
	if err != nil {
		return nil, err
	}
	types, err := t.db.AssetType.Query().Where(assettype.TenantId(t.tenant.Uuid())).All(ctx)
	if err != nil {
		return nil, err
	}
	models, err := t.db.ItemModel.Query().Where(itemmodel.TenantId(t.tenant.Uuid())).All(ctx)
	if err != nil {
		return nil, err
	}
	byId := map[uuid.UUID]*ent.Asset{}
	custodians := []uuid.UUID{}
	for _, a := range as {
		byId[a.Id] = a
		custodians = append(custodians, a.CustodianId)
	}
	people := namer{t: t}
	if err := people.readApart(custodians); err != nil {
		return nil, err
	}
	typeName := map[uuid.UUID]string{}
	for _, v := range types {
		typeName[v.Id] = v.Name
	}
	model := map[uuid.UUID]*ent.ItemModel{}
	for _, v := range models {
		model[v.Id] = v
	}
	path := func(a *ent.Asset) string {
		names := []string{}
		for p, n := a.ParentId, 0; p != nil && n < 64; n++ {
			v, ok := byId[*p]
			if !ok {
				break
			}
			names = append([]string{v.Name}, names...)
			p = v.ParentId
		}
		return strings.Join(names, "/")
	}

	keys := map[string]bool{}
	for _, a := range as {
		for k := range a.Attributes {
			keys[k] = true
		}
	}
	attrs := sortedKeys(keys)

	rank := map[string]int{"space": 0, "group": 1, "kit": 2, "item": 3}
	slices.SortStableFunc(as, func(a, b *ent.Asset) int {
		if d := rank[a.Kind] - rank[b.Kind]; d != 0 {
			return d
		}
		if a.Kind == "space" {
			if d := strings.Compare(path(a)+"/"+a.Name, path(b)+"/"+b.Name); d != 0 {
				return d
			}
		}
		return strings.Compare(a.Tag, b.Tag)
	})

	header := []string{"태그", "이름", "종류", "유형", "모델", "제조사", "시리얼", "상태", "컨디션", "위치", "위치태그", "사용자", "취득일", "설명"}
	for _, k := range attrs {
		header = append(header, "속성."+k)
	}
	rows := [][]string{header}
	for _, a := range as {
		var mName, maker, loc, acquired string
		if m, ok := model[a.ModelId]; ok {
			mName, maker = m.Name, m.Maker
		}
		if a.ParentId != nil {
			if p, ok := byId[*a.ParentId]; ok {
				loc = p.Tag
			}
		}
		if a.DateAcquired != nil {
			acquired = a.DateAcquired.In(t.zone()).Format(time.DateOnly)
		}
		// A column no `personal` declaration can see: the file carries the
		// custodian's name, and the team's beside it for a name two go by,
		// so the download is of them (loft#136).
		custodian := ""
		if a.CustodianId != (uuid.UUID{}) {
			custodian = people.apart(a.CustodianId)
		}
		row := []string{
			a.Tag, a.Name, or(kindSay[a.Kind], a.Kind), typeName[a.TypeId], mName, maker, a.Serial,
			or(statusSay[a.Status], a.Status), or(conditionSay[a.Condition], a.Condition),
			path(a), loc, custodian, acquired, a.Desc,
		}
		for _, k := range attrs {
			row = append(row, a.Attributes[k])
		}
		rows = append(rows, row)
	}

	return writeCSV("loft-assets-"+t.now.In(t.zone()).Format("20060102"), rows)
}

// Form writes the form bulk registration reads: its header, and nothing of
// the register, so that what it hands out is nobody's.
func (s domainAsset) Form(ctx context.Context, _ *app.AssetFormRequest) (*app.AssetExportResponse, error) {
	if _, err := s.read(ctx); err != nil {
		return nil, err
	}

	return registerForm()
}

// writeCSV is `rows` as a CSV, with the mark Excel reads it as UTF-8 by.
func writeCSV(name string, rows [][]string) (*app.AssetExportResponse, error) {
	b := bytes.Buffer{}
	b.WriteString("\ufeff")
	w := csv.NewWriter(&b)
	if err := w.WriteAll(rows); err != nil {
		return nil, err
	}
	return app.AssetExportResponse_builder{
		Data:        b.Bytes(),
		ContentType: "text/csv; charset=utf-8",
		Name:        name + ".csv",
	}.Build(), nil
}
